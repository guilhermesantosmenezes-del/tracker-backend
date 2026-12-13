// Carrinho abandonado.
// No checkout, a pessoa digita o e-mail e marca "pode me mandar um lembrete". O carrinho fica guardado
// (KV, some sozinho em 14 dias). De hora em hora, o servidor manda UM lembrete para quem parou há mais de
// 3 horas e não comprou. Quando o pedido é feito, o carrinho é apagado e o lembrete não sai.
//   POST /api/carrinho              { email, nome, itens, consentimento }  (consentimento false apaga)
//   GET  /api/carrinho/:id          itens para refazer o carrinho (link do e-mail)
//   GET  /api/carrinho/:id/sair     nunca mais manda lembrete para esse e-mail
//   GET  /api/painel/carrinhos      lista para o app (rota do painel)

import { ErroCliente, json } from './comum.js';
import { catalogoAtual } from './painel.js';
import { enviarEmail, CNPJ, ENDERECO } from './emails.js';
import { avisarCarrinhosParados } from './notificacoes.js';
import { precoVariante } from '../../site/js/frete-calc.js';

const ESPERA_MS = 3 * 60 * 60 * 1000; // lembrete 3 h depois da última mexida
const VALIDADE_S = 14 * 24 * 60 * 60;
const codificador = new TextEncoder();
const emailLimpo = (v) => String(v ?? '').trim().toLowerCase().slice(0, 120);
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Id do carrinho: assinatura do e-mail. Não dá para adivinhar o carrinho de alguém só sabendo o e-mail.
async function idDoEmail(email, env) {
  const segredo = env.CLIENTE_SEGREDO || `${env.ADMIN_SENHA || ''}:clientes`;
  const chave = await crypto.subtle.importKey('raw', codificador.encode(`${segredo}:carrinho`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', chave, codificador.encode(email)));
  return [...bytes.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function rotaCarrinho(request, url, env, cors) {
  if (!url.pathname.startsWith('/api/carrinho')) return null;
  try {
    if (!env.PEDIDOS) throw new ErroCliente('Carrinho salvo ainda não está ligado.');
    const partes = url.pathname.split('/').filter(Boolean); // api, carrinho, id, sair
    if (request.method === 'POST' && partes.length === 2) return json(await guardar(await request.json().catch(() => ({})), env), 200, cors);
    if (request.method === 'GET' && partes.length === 3) {
      const c = await env.PEDIDOS.get(`carrinho:${partes[2]}`, 'json');
      if (!c) throw new ErroCliente('Este carrinho já expirou.');
      return json({ itens: c.itens.map(({ id, variante, qtd }) => ({ id, variante, qtd })), email: c.email, nome: c.nome }, 200, cors);
    }
    if (request.method === 'GET' && partes.length === 4 && partes[3] === 'sair') {
      const c = await env.PEDIDOS.get(`carrinho:${partes[2]}`, 'json');
      if (c) {
        await env.PEDIDOS.put(`sem-lembrete:${c.email}`, '1');
        await env.PEDIDOS.delete(`carrinho:${partes[2]}`);
      }
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:Arial;background:#222;color:#ebe5d6;padding:40px 24px"><h1>Pronto.</h1><p>Não vamos mais mandar lembretes de carrinho para este e-mail.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return json({ erro: 'Rota não encontrada.' }, 404, cors);
  } catch (erro) {
    if (erro instanceof ErroCliente) return json({ erro: erro.message }, 400, cors);
    console.error(erro);
    return json({ erro: 'Erro no servidor. Tente de novo em instantes.' }, 500, cors);
  }
}

async function guardar(corpo, env) {
  const email = emailLimpo(corpo.email);
  if (!emailValido(email)) throw new ErroCliente('Confira o e-mail.');
  const id = await idDoEmail(email, env);
  if (corpo.consentimento !== true) {
    await env.PEDIDOS.delete(`carrinho:${id}`);
    return { guardado: false };
  }
  if (await env.PEDIDOS.get(`sem-lembrete:${email}`)) await env.PEDIDOS.delete(`sem-lembrete:${email}`); // marcou de novo: vale a escolha nova
  const catalogo = await catalogoAtual(env);
  // Com peça da Europe Collection, o carrinho é em euro (igual na loja).
  const europa = (Array.isArray(corpo.itens) ? corpo.itens : []).some((i) => catalogo.produtos.find((x) => x.id === i.id)?.colecao === 'europa');
  const moeda = europa ? 'EUR' : 'BRL';
  const preco = (v) => { try { return precoVariante(v, moeda); } catch { return v.preco; } };
  const itens = (Array.isArray(corpo.itens) ? corpo.itens : []).slice(0, 30).map((i) => {
    const p = catalogo.produtos.find((x) => x.id === i.id);
    const v = p?.variantes.find((x) => x.id === i.variante);
    if (!p || !v) return null;
    const qtd = Math.max(1, Math.min(20, Math.trunc(Number(i.qtd) || 1)));
    return { id: p.id, variante: v.id, qtd, nome: `${p.nome}${v.valores?.length ? ` (${v.valores.join(', ')})` : ''}`, preco: preco(v), foto: p.miniatura || p.imagens?.[0] || '' };
  }).filter(Boolean);
  if (!itens.length) throw new ErroCliente('Carrinho vazio.');
  const antes = await env.PEDIDOS.get(`carrinho:${id}`, 'json');
  const agora = Date.now();
  const carrinho = {
    id, email, nome: String(corpo.nome || '').trim().slice(0, 80) || antes?.nome || '', itens, moeda,
    criadoEm: antes?.criadoEm || agora, atualizadoEm: agora, lembradoEm: null,
  };
  await env.PEDIDOS.put(`carrinho:${id}`, JSON.stringify(carrinho), { expirationTtl: VALIDADE_S });
  return { guardado: true };
}

// Chamado quando um pedido é salvo: quem comprou não recebe lembrete.
export async function esquecerCarrinho(env, email) {
  const limpo = emailLimpo(email);
  if (!env.PEDIDOS || !emailValido(limpo)) return;
  await env.PEDIDOS.delete(`carrinho:${await idDoEmail(limpo, env)}`);
}

async function todosOsCarrinhos(env) {
  const lista = await env.PEDIDOS.list({ prefix: 'carrinho:', limit: 1000 });
  return (await Promise.all(lista.keys.map((k) => env.PEDIDOS.get(k.name, 'json')))).filter(Boolean);
}

// Roda de hora em hora (cron do wrangler.toml).
export async function lembrarCarrinhos(env, agora = Date.now()) {
  if (!env.PEDIDOS) return { enviados: 0 };
  let enviados = 0;
  const carrinhos = await todosOsCarrinhos(env);
  // Aviso no celular do lojista (independe do lembrete ao cliente): uma vez por carrinho.
  const parados = carrinhos.filter((c) => !c.lojistaAvisadoEm && agora - c.atualizadoEm >= ESPERA_MS);
  if (parados.length) {
    await avisarCarrinhosParados(env, parados);
    for (const c of parados) {
      c.lojistaAvisadoEm = agora;
      if (c.lembradoEm || (await env.PEDIDOS.get(`sem-lembrete:${c.email}`))) await env.PEDIDOS.put(`carrinho:${c.id}`, JSON.stringify(c), { expirationTtl: VALIDADE_S });
    }
  }
  for (const c of carrinhos) {
    if (c.lembradoEm || agora - c.atualizadoEm < ESPERA_MS) continue;
    if (await env.PEDIDOS.get(`sem-lembrete:${c.email}`)) continue;
    const r = await enviarEmail(env, { para: c.email, ...emailDoCarrinho(c, env) });
    c.lembradoEm = agora;
    c.lembrete = r.ok ? 'enviado' : r.motivo;
    await env.PEDIDOS.put(`carrinho:${c.id}`, JSON.stringify(c), { expirationTtl: VALIDADE_S });
    if (r.ok) enviados += 1;
    if (enviados >= 50) break; // folga no limite grátis de 100 e-mails por dia
  }
  return { enviados };
}

const valor = (v, moeda = 'BRL') => Number(v || 0).toLocaleString(moeda === 'EUR' ? 'pt-PT' : 'pt-BR', { style: 'currency', currency: moeda });

export function emailDoCarrinho(c, env) {
  const brl = (v) => valor(v, c.moeda);
  const nome = (c.nome || '').split(' ')[0];
  const voltar = `${env.SITE_URL || ''}/#/carrinho?voltar=${c.id}`;
  const sair = `${env.API_URL || ''}/api/carrinho/${c.id}/sair`;
  const foto = (src) => (src && src.startsWith('/') ? `${env.API_URL || ''}${src}` : src);
  const en = c.moeda === 'EUR';
  const t = en ? {
    oi: 'Hi', deixou: 'You left these items in your PARANOIA cart:', terminar: 'To finish your order', sair: 'Don\'t want these reminders?',
    lang: 'en', titulo: 'You left something in your cart', corpo: 'We saved the items you picked. Tap the button to continue where you stopped.',
    botao: 'Back to cart', rodape: 'You got this email because you asked for a reminder at checkout. It is the only one we send about this cart.',
    sairLink: 'Stop reminders', assunto: 'Your items are still in your cart',
  } : {
    oi: 'Oi', deixou: 'Você deixou estas peças no carrinho da PARANOIA:', terminar: 'Para terminar a compra', sair: 'Não quer mais esse tipo de lembrete?',
    lang: 'pt-BR', titulo: 'Ficou alguma coisa no carrinho', corpo: 'Guardamos as peças que você escolheu. É só tocar no botão para continuar de onde parou.',
    botao: 'Voltar para o carrinho', rodape: 'Você recebeu este e-mail porque pediu um lembrete no checkout. É o único que mandamos sobre este carrinho.',
    sairLink: 'Não quero mais lembretes', assunto: 'Suas peças ainda estão no carrinho',
  };
  const texto = [
    `${t.oi}${nome ? `, ${nome}` : ''}!`, '',
    t.deixou,
    ...c.itens.map((i) => `${i.qtd}× ${i.nome} · ${brl(i.preco * i.qtd)}`), '',
    `${t.terminar}: ${voltar}`, '',
    `${t.sair} ${sair}`,
  ].join('\n');
  const html = `<!doctype html><html lang="${t.lang}"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  <p style="font:700 13px 'Courier New',monospace;letter-spacing:.1em;color:#e8c547;margin:0 0 24px">PARANOIA</p>
  <h1 style="font-size:26px;margin:0 0 16px;color:#ffffff">${t.titulo}</h1>
  <p style="font-size:16px;line-height:1.5;margin:0 0 20px">${t.oi}${nome ? `, ${esc(nome)}` : ''}! ${t.corpo}</p>
  ${c.itens.map((i) => `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 12px"><tr>
    ${i.foto ? `<td style="width:72px;padding:0 12px 0 0;vertical-align:top"><img src="${esc(foto(i.foto))}" width="72" height="90" alt="" style="display:block;object-fit:cover;background:#2c2c2c"></td>` : ''}
    <td style="vertical-align:top;font-size:15px;line-height:1.4">${i.qtd}× ${esc(i.nome)}<br><b>${brl(i.preco * i.qtd)}</b></td></tr></table>`).join('')}
  <p style="margin:24px 0 0"><a href="${esc(voltar)}" style="display:inline-block;background:#e8c547;color:#1b1b1b;text-decoration:none;font-weight:700;padding:12px 20px">${t.botao}</a></p>
  <p style="margin:28px 0 0;font-size:12px;color:#9b9890">${t.rodape} <a href="${esc(sair)}" style="color:#9b9890">${t.sairLink}</a>.</p>
  <p style="margin:16px 0 0;font-size:11px;color:#6f6c66">PARANOIA · CNPJ ${CNPJ}<br>${ENDERECO}</p>
</div></body></html>`;
  return { assunto: t.assunto, texto, html };
}

// Lista para o app de gestão.
export async function listaDeCarrinhos(env) {
  if (!env.PEDIDOS) return { carrinhos: [] };
  const lista = (await todosOsCarrinhos(env)).sort((a, b) => b.atualizadoEm - a.atualizadoEm).slice(0, 100);
  return {
    carrinhos: lista.map((c) => ({
      email: c.email, nome: c.nome, atualizadoEm: c.atualizadoEm, lembradoEm: c.lembradoEm, lembrete: c.lembrete || null,
      moeda: c.moeda || 'BRL', itens: c.itens.map(({ nome, qtd, preco }) => ({ nome, qtd, preco })), total: c.itens.reduce((s, i) => s + i.preco * i.qtd, 0),
    })),
  };
}
