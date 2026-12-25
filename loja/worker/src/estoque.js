// Aviso de "voltou ao estoque".
//   POST /api/aviso-estoque  { email, produto, variante, consentimento: true }
//   GET  /api/painel/esperas  quantas pessoas esperam por produto e variação (rota do painel)
// Quando o app religa uma variação esgotada, cada pessoa da fila recebe um e-mail e a fila some.
// Fica no KV: espera:<produto>|<variante> = [{ email, em }].

import { ErroCliente, json } from './comum.js';
import { catalogoAtual } from './painel.js';
import { enviarEmail, LOGO_EMAIL } from './emails.js';

const LIMITE_FILA = 300;
const emailLimpo = (v) => String(v ?? '').trim().toLowerCase().slice(0, 120);
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const chaveFila = (produto, variante) => `espera:${produto}|${variante}`;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TEXTO_CONSENTIMENTO = 'Aceito receber um e-mail da PARANOIA quando esta peça voltar ao estoque.';

export async function rotaAvisoEstoque(request, url, env, cors) {
  if (url.pathname !== '/api/aviso-estoque') return null;
  try {
    if (request.method !== 'POST') return json({ erro: 'Rota não encontrada.' }, 404, cors);
    if (!env.PEDIDOS) throw new ErroCliente('O aviso de estoque ainda não está ligado.');
    return json(await entrarNaFila(env, await request.json().catch(() => ({}))), 200, cors);
  } catch (erro) {
    if (erro instanceof ErroCliente) return json({ erro: erro.message }, 400, cors);
    console.error(erro);
    return json({ erro: 'Erro no servidor. Tente de novo em instantes.' }, 500, cors);
  }
}

async function entrarNaFila(env, corpo) {
  const email = emailLimpo(corpo.email);
  if (!emailValido(email)) throw new ErroCliente('Confira o e-mail.');
  if (corpo.consentimento !== true) throw new ErroCliente('Marque que aceita receber o aviso por e-mail.');
  const catalogo = await catalogoAtual(env);
  const produto = catalogo.produtos.find((p) => p.id === corpo.produto && !p.oculto);
  const variante = produto?.variantes.find((v) => v.id === String(corpo.variante).split('~')[0]);
  if (!variante) throw new ErroCliente('Peça não encontrada.');
  // Em breve: a fila é de quem quer saber do lançamento, mesmo com a opção ligada.
  if (variante.disponivel && !produto.esgotado && !produto.em_breve) throw new ErroCliente('Essa opção já está disponível. É só comprar.');
  const chave = chaveFila(produto.id, variante.id);
  const fila = (await env.PEDIDOS.get(chave, 'json')) || [];
  if (fila.some((f) => f.email === email)) return { ok: true, jaNaFila: true };
  if (fila.length >= LIMITE_FILA) throw new ErroCliente('A lista de espera desta peça está cheia. Fale com a gente no WhatsApp.');
  fila.push({ email, em: new Date().toISOString(), consentimento: TEXTO_CONSENTIMENTO });
  await env.PEDIDOS.put(chave, JSON.stringify(fila));
  return { ok: true, jaNaFila: false };
}

// Chamado pelo painel depois de salvar um produto: avisa quem esperava pelas variações que voltaram.
export async function avisarQuemEspera(env, antes, depois) {
  if (!env.PEDIDOS || !depois || depois.oculto || depois.em_breve || depois.esgotado) return { avisados: 0, pendentes: 0 };
  // Saiu do "Em breve" (ou deixou de estar esgotado/escondido): todas as opções ligadas valem como "voltou".
  const lancou = !!antes?.em_breve;
  const liberou = lancou || !!antes?.esgotado || !!antes?.oculto;
  let avisados = 0;
  let pendentes = 0;
  for (const v of depois.variantes) {
    const velha = antes?.variantes.find((x) => x.id === v.id);
    const voltou = v.disponivel && (!velha || !velha.disponivel || liberou);
    if (!voltou) continue;
    const chave = chaveFila(depois.id, v.id);
    const fila = await env.PEDIDOS.get(chave, 'json');
    if (!fila?.length) continue;
    const conteudo = emailDeEstoque(depois, v, env, lancou);
    const falharam = [];
    for (const f of fila) {
      const r = await enviarEmail(env, { para: f.email, ...conteudo });
      if (r.ok) avisados += 1;
      else falharam.push(f);
    }
    // Quem não recebeu (e-mail desligado, limite do dia) continua na fila para a próxima vez.
    pendentes += falharam.length;
    if (falharam.length) await env.PEDIDOS.put(chave, JSON.stringify(falharam));
    else await env.PEDIDOS.delete(chave);
  }
  return { avisados, pendentes };
}

function emailDeEstoque(produto, variante, env, lancou = false) {
  const nome = `${produto.nome}${variante.valores?.length ? ` (${variante.valores.join(', ')})` : ''}`;
  const link = `${env.SITE_URL || ''}/#/p/${produto.id}`;
  const foto = produto.miniatura || produto.imagens?.[0] || '';
  const fotoUrl = foto.startsWith('/') ? `${env.API_URL || ''}${foto}` : foto;
  if (produto.colecao === 'europa') return emailDeEstoqueEmIngles(nome, link, fotoUrl);
  if (lancou) return emailDeLancamento(nome, link, fotoUrl);
  const texto = [
    'Oi!', '',
    `Voltou ao estoque: ${nome}.`,
    'O estoque é pequeno, então não deixa pra depois.', '',
    `Comprar: ${link}`, '',
    'Você recebeu este e-mail porque pediu o aviso na página da peça. É um aviso só.',
  ].join('\n');
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  ${LOGO_EMAIL}
  <h1 style="font-size:26px;margin:0 0 16px;color:#ffffff">Voltou ao estoque</h1>
  ${fotoUrl ? `<img src="${esc(fotoUrl)}" width="512" alt="" style="display:block;width:100%;max-width:512px;height:auto;margin:0 0 16px;background:#2c2c2c">` : ''}
  <p style="font-size:17px;line-height:1.5;margin:0 0 8px;color:#ffffff"><b>${esc(nome)}</b></p>
  <p style="font-size:15px;line-height:1.5;margin:0 0 20px">O estoque é pequeno, então não deixa pra depois.</p>
  <p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:#e8c547;color:#1b1b1b;text-decoration:none;font-weight:700;padding:12px 20px">Comprar agora</a></p>
  <p style="margin:28px 0 0;font-size:12px;color:#9b9890">Você recebeu este e-mail porque pediu o aviso na página da peça. É um aviso só.</p>
</div></body></html>`;
  return { assunto: `Voltou ao estoque: ${nome}`, texto, html };
}

// "Em breve" desligado no app: avisa quem pediu na página da peça.
function emailDeLancamento(nome, link, fotoUrl) {
  const texto = ['Oi!', '', `Chegou: ${nome}.`, 'Você pediu para saber quando lançasse. Já dá para comprar.', '',
    `Comprar: ${link}`, '', 'Você recebeu este e-mail porque pediu o aviso na página da peça. É um aviso só.'].join('\n');
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  ${LOGO_EMAIL}
  <h1 style="font-size:26px;margin:0 0 16px;color:#ffffff">Chegou</h1>
  ${fotoUrl ? `<img src="${esc(fotoUrl)}" width="512" alt="" style="display:block;width:100%;max-width:512px;height:auto;margin:0 0 16px;background:#2c2c2c">` : ''}
  <p style="font-size:17px;line-height:1.5;margin:0 0 8px;color:#ffffff"><b>${esc(nome)}</b></p>
  <p style="font-size:15px;line-height:1.5;margin:0 0 20px">Você pediu para saber quando lançasse. Já dá para comprar.</p>
  <p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:#e8c547;color:#1b1b1b;text-decoration:none;font-weight:700;padding:12px 20px">Comprar agora</a></p>
  <p style="margin:28px 0 0;font-size:12px;color:#9b9890">Você recebeu este e-mail porque pediu o aviso na página da peça. É um aviso só.</p>
</div></body></html>`;
  return { assunto: `Chegou: ${nome}`, texto, html };
}

function emailDeEstoqueEmIngles(nome, link, fotoUrl) {
  const texto = ['Hi!', '', `Back in stock: ${nome}.`, '', `Buy: ${link}`, '',
    'You got this email because you asked for it on the product page. We send it only once.'].join('\n');
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  ${LOGO_EMAIL}
  <h1 style="font-size:26px;margin:0 0 16px;color:#ffffff">Back in stock</h1>
  ${fotoUrl ? `<img src="${esc(fotoUrl)}" width="512" alt="" style="display:block;width:100%;max-width:512px;height:auto;margin:0 0 16px;background:#2c2c2c">` : ''}
  <p style="font-size:17px;line-height:1.5;margin:0 0 20px;color:#ffffff"><b>${esc(nome)}</b></p>
  <p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:#e8c547;color:#1b1b1b;text-decoration:none;font-weight:700;padding:12px 20px">Buy now</a></p>
  <p style="margin:28px 0 0;font-size:12px;color:#9b9890">You got this email because you asked for it on the product page. We send it only once.</p>
</div></body></html>`;
  return { assunto: `Back in stock: ${nome}`, texto, html };
}

// Para o app: { "produto|variante": quantidade }.
export async function esperas(env) {
  if (!env.PEDIDOS) return { esperas: {} };
  const lista = await env.PEDIDOS.list({ prefix: 'espera:', limit: 1000 });
  const filas = await Promise.all(lista.keys.map(async (k) => [k.name.slice(7), ((await env.PEDIDOS.get(k.name, 'json')) || []).length]));
  return { esperas: Object.fromEntries(filas.filter(([, n]) => n > 0)) };
}
