// Notificações no celular do lojista (Web Push, grátis): venda nova e visitas no site.
// Funciona no Android (Chrome) e no iPhone com iOS 16.4+ quando o app está na Tela de Início.
//
// Não precisa de chave nem de serviço pago: o par de chaves VAPID é criado na primeira vez e fica no KV.
// Dados no KV PEDIDOS:
//   push-vapid       chaves VAPID (JWK)
//   push-inscricoes  aparelhos que ativaram ({ endpoint, keys, aparelho, criadoEm })
//   push-ajustes     { vendas: true, carrinhos: true, visitas: 'desligado' | 'cada' | 'hora' }
//   push-visita      última notificação de visita (para não virar spam)
//
// Rotas (com token do app):
//   GET    /api/painel/notificacoes            chave pública, ajustes e quantos aparelhos
//   POST   /api/painel/notificacoes            { inscricao, aparelho } ativa este aparelho
//   DELETE /api/painel/notificacoes            { endpoint } desativa este aparelho
//   PUT    /api/painel/notificacoes/ajustes   { vendas, visitas }
//   POST   /api/painel/notificacoes/teste     manda uma notificação de teste

import { ErroCliente } from './comum.js';
import { enviarEmail } from './emails.js';
import { catalogoAtual } from './painel.js';

const AJUSTES_PADRAO = { vendas: true, carrinhos: true, visitas: 'desligado' };
// Ícones escolhidos pelo Guilherme.
const ICONE = { venda: '🛒💣', visita: '💥', carrinho: '💭🛒' };
const MODOS_VISITA = ['desligado', 'cada', 'hora'];
const INTERVALO_VISITA_MS = 5 * 60 * 1000; // no máximo um aviso de visita a cada 5 minutos

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = (texto) => {
  const base = String(texto).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(base + '='.repeat((4 - (base.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const juntar = (...partes) => {
  const total = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { total.set(p, i); i += p.length; }
  return total;
};
const utf8 = (t) => new TextEncoder().encode(t);

// ---------- chaves VAPID ----------

async function chavesVapid(env) {
  let guardadas = await env.PEDIDOS.get('push-vapid', 'json');
  if (!guardadas) {
    const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    guardadas = { privada: await crypto.subtle.exportKey('jwk', par.privateKey), publica: b64url(await crypto.subtle.exportKey('raw', par.publicKey)) };
    await env.PEDIDOS.put('push-vapid', JSON.stringify(guardadas));
  }
  return guardadas;
}

async function cabecalhoVapid(env, endpoint) {
  const { privada, publica } = await chavesVapid(env);
  const chave = await crypto.subtle.importKey('jwk', privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const site = /^https:\/\//.test(env.SITE_URL || '') ? env.SITE_URL : 'https://suaparanoia.com.br';
  const corpo = `${b64url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64url(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site })))}`;
  const assinatura = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, utf8(corpo));
  return `vapid t=${corpo}.${b64url(assinatura)}, k=${publica}`;
}

// ---------- criptografia do conteúdo (RFC 8291, aes128gcm) ----------

async function hkdf(sal, ikm, info, bytes) {
  const chave = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, chave, bytes * 8));
}

export async function cifrarMensagem(inscricao, texto) {
  const doAparelho = deB64url(inscricao.keys.p256dh);
  const segredo = deB64url(inscricao.keys.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const localPublica = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const chaveDoAparelho = await crypto.subtle.importKey('raw', doAparelho, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const compartilhado = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: chaveDoAparelho }, local.privateKey, 256));
  const ikm = await hkdf(segredo, compartilhado, juntar(utf8('WebPush: info\0'), doAparelho, localPublica), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const chaveAes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, chaveAes, juntar(utf8(texto), new Uint8Array([2]))));
  const tamanho = new Uint8Array([0, 0, 16, 0]); // registro de 4096 bytes
  return juntar(sal, tamanho, new Uint8Array([localPublica.length]), localPublica, cifrado);
}

// ---------- envio ----------

async function lerInscricoes(env) { return (await env.PEDIDOS.get('push-inscricoes', 'json')) || []; }
export async function lerAjustes(env) { return { ...AJUSTES_PADRAO, ...((await env.PEDIDOS?.get('push-ajustes', 'json')) || {}) }; }

// Manda para todos os aparelhos ativados. Tira da lista os que o serviço diz que não existem mais.
export async function notificar(env, { titulo, texto, url = './', tag, imagem }) {
  if (!env.PEDIDOS) return { enviados: 0, aparelhos: 0 };
  const inscricoes = await lerInscricoes(env);
  if (!inscricoes.length) return { enviados: 0, aparelhos: 0 };
  const mensagem = JSON.stringify({ titulo, texto, url, tag, ...(imagem ? { imagem } : {}) });
  const mortos = new Set();
  const respostas = [];
  let enviados = 0;
  await Promise.all(inscricoes.map(async (i) => {
    try {
      const r = await fetch(i.endpoint, {
        method: 'POST',
        headers: {
          Authorization: await cabecalhoVapid(env, i.endpoint),
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '86400',
          Urgency: 'high',
          ...(tag ? { Topic: tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) } : {}),
        },
        body: await cifrarMensagem(i, mensagem),
      });
      if (r.status === 404 || r.status === 410) mortos.add(i.endpoint);
      if (r.ok) enviados += 1;
      const detalhe = r.ok ? '' : (await r.text()).slice(0, 200);
      if (!r.ok) console.log('push recusado', r.status, detalhe);
      respostas.push({ aparelho: i.aparelho, status: r.status, detalhe });
    } catch (erro) { console.log('push falhou', erro.message); respostas.push({ aparelho: i.aparelho, status: 0, detalhe: erro.message }); }
  }));
  await env.PEDIDOS.put('push-ultimo-envio', JSON.stringify({ em: new Date().toISOString(), titulo, respostas }));
  if (mortos.size) await env.PEDIDOS.put('push-inscricoes', JSON.stringify(inscricoes.filter((i) => !mortos.has(i.endpoint))));
  return { enviados, aparelhos: inscricoes.length - mortos.size };
}

const dinheiro = (v, moeda = 'BRL') => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }).format(Number(v) || 0);

// Foto da peça para a notificação (o Android mostra grande; o iPhone ignora).
const fotoAbsoluta = (src, env) => {
  if (!src || /^https?:\/\//.test(src)) return src || '';
  if (src.startsWith('/api/')) return `${(env.API_URL || '').replace(/\/$/, '')}${src}`;
  return `${(env.SITE_URL || '').replace(/\/$/, '')}/${src.replace(/^\//, '')}`;
};

// "/p/camiseta-x" vira "vendo Reign in Hell"; a home vira "na página inicial".
async function ondeEsta(env, pagina) {
  if (pagina === '/' || !pagina) return 'na página inicial';
  const produto = pagina.match(/^\/p\/([^/?#]+)/)?.[1];
  if (produto) {
    const p = (await catalogoAtual(env).catch(() => null))?.produtos.find((x) => x.id === decodeURIComponent(produto));
    return `vendo ${p?.nome || produto}`;
  }
  const nomes = { '/carrinho': 'no carrinho', '/checkout': 'no checkout', '/conta': 'na conta', '/busca': 'buscando' };
  if (nomes[pagina]) return nomes[pagina];
  const estilo = pagina.match(/^\/c\/([^/?#]+)/)?.[1];
  return estilo ? `olhando ${decodeURIComponent(estilo).replace(/-/g, ' ')}` : `em ${pagina}`;
}
async function fotoDoProduto(env, id) {
  try {
    const p = (await catalogoAtual(env)).produtos.find((x) => x.id === id);
    return fotoAbsoluta(p?.miniatura || p?.imagens?.[0] || '', env);
  } catch { return ''; }
}
const semDetalhe = (nome) => String(nome || '').replace(/\s*\(\)$/, '').replace(/\s*\/\s*/g, '/');
const outrasPecas = (n) => (n > 0 ? ` +${n} peça${n === 1 ? '' : 's'}` : '');

// Venda paga (ou pedido de teste na loja de teste): notificação e, se o Resend estiver ligado, e-mail para a loja.
export async function avisarVendaNova(env, pedido, { teste = false } = {}) {
  try {
    const ajustes = await lerAjustes(env);
    const itens = pedido.itens || [];
    const pecas = itens.reduce((n, i) => n + (Number(i.qtd) || 1), 0);
    const principal = itens[0];
    const c = pedido.cliente || {};
    const lugar = c.pais && c.pais !== 'BR' ? [c.cidade, c.pais].filter(Boolean).join(', ') : [c.cidade, c.estado].filter(Boolean).join('/');
    const titulo = `${ICONE.venda} ${teste ? 'Pedido de teste' : 'Venda nova'}: ${dinheiro(pedido.total, pedido.moeda)}`;
    const texto = [
      principal ? `${principal.qtd > 1 ? `${principal.qtd}× ` : ''}${semDetalhe(principal.nome)}${outrasPecas(pecas - (Number(principal.qtd) || 1))}` : `${pecas} peça${pecas === 1 ? '' : 's'}`,
      lugar,
      String(c.nome || '').split(' ')[0],
    ].filter(Boolean).join(' · ');
    if (ajustes.vendas) {
      await notificar(env, {
        titulo, texto, url: `./#/pedidos/${encodeURIComponent(pedido.numero)}`, tag: `venda-${pedido.numero}`,
        imagem: principal ? await fotoDoProduto(env, principal.id) : '',
      });
    }
    const para = env.EMAIL_AVISOS || env.EMAIL_RESPOSTA;
    if (!teste && para) {
      const app = env.SITE_URL ? `${env.SITE_URL.replace(/\/$/, '')}/painel/#/pedidos/${encodeURIComponent(pedido.numero)}` : '';
      const lista = itens.map((i) => `${i.qtd}× ${i.nome}`).join('\n');
      await enviarEmail(env, {
        para,
        assunto: `${ICONE.venda} Venda nova: ${dinheiro(pedido.total, pedido.moeda)} (${pedido.numero})`,
        texto: `Venda paga na loja.\n\nPedido ${pedido.numero}\n${lista}\nTotal: ${dinheiro(pedido.total, pedido.moeda)}\nCliente: ${c.nome || ''}${lugar ? ` (${lugar})` : ''}\n${app ? `\nAbrir no app: ${app}` : ''}`,
      });
    }
  } catch (erro) { console.log('aviso de venda falhou', erro.message); }
}

// Carrinho parado há 3 horas (o mesmo momento do lembrete ao cliente). Um aviso por carrinho.
// Muitos de uma vez (ex.: o cron ficou parado) viram um aviso só.
export async function avisarCarrinhosParados(env, carrinhos) {
  try {
    if (!carrinhos.length || !(await lerAjustes(env)).carrinhos) return;
    const total = (c) => c.itens.reduce((n, i) => n + i.preco * i.qtd, 0);
    if (carrinhos.length > 3) {
      const soma = carrinhos.filter((c) => (c.moeda || 'BRL') === 'BRL').reduce((n, c) => n + total(c), 0);
      await notificar(env, { titulo: `${ICONE.carrinho} ${carrinhos.length} carrinhos parados`, texto: `${dinheiro(soma)} em peças esperando. Toque para ver a lista.`, url: './#/', tag: 'carrinhos' });
      return;
    }
    for (const c of carrinhos) {
      const [primeiro] = c.itens;
      const pecas = c.itens.reduce((n, i) => n + i.qtd, 0);
      await notificar(env, {
        titulo: `${ICONE.carrinho} Carrinho parado: ${dinheiro(total(c), c.moeda)}`,
        texto: [`${semDetalhe(primeiro?.nome)}${outrasPecas(pecas - (primeiro?.qtd || 1))}`, String(c.nome || '').split(' ')[0] || c.email].filter(Boolean).join(' · '),
        url: './#/', tag: `carrinho-${c.id}`, imagem: fotoAbsoluta(primeiro?.foto, env),
      });
    }
  } catch (erro) { console.log('aviso de carrinho falhou', erro.message); }
}

// Primeira página de uma visita nova. Modo "cada": avisa na hora, no máximo uma vez a cada 10 minutos.
export async function avisarVisitaNova(env, { pagina, origem, aparelho, pais, cidade }) {
  try {
    const ajustes = await lerAjustes(env);
    if (ajustes.visitas !== 'cada') return;
    const ultima = (await env.PEDIDOS.get('push-visita', 'json')) || { em: 0, juntas: 0 };
    const agora = Date.now();
    if (agora - ultima.em < INTERVALO_VISITA_MS) {
      await env.PEDIDOS.put('push-visita', JSON.stringify({ ...ultima, juntas: ultima.juntas + 1 }));
      return;
    }
    const mais = ultima.juntas ? ` (+${ultima.juntas} desde o último aviso)` : '';
    const de = origem && origem !== 'direto' ? ` pelo ${origem}` : '';
    const r = await notificar(env, {
      titulo: `${ICONE.visita} Alguém entrou no site`,
      texto: `${aparelho || 'Visitante'}${cidade ? ` de ${cidade}` : ''}${pais && pais !== 'BR' && pais !== '??' ? ` (${pais})` : ''}${de}, ${await ondeEsta(env, pagina)}${mais}`,
      url: './#/acessos',
      tag: 'visita',
    });
    // Só conta a janela se o aviso chegou a algum aparelho (antes, um aviso sem aparelho ativado bloqueava os próximos).
    if (r.enviados) await env.PEDIDOS.put('push-visita', JSON.stringify({ em: agora, juntas: 0 }));
  } catch (erro) { console.log('aviso de visita falhou', erro.message); }
}

// Modo "hora": o cron de hora em hora manda um resumo, se alguém entrou.
export async function resumoDeVisitas(env) {
  try {
    if (!env.PEDIDOS || !env.ACESSOS) return;
    const ajustes = await lerAjustes(env);
    if (ajustes.visitas !== 'hora') return;
    const desde = Date.now() - 3600000;
    const linha = await env.ACESSOS.prepare(
      "SELECT COUNT(DISTINCT visita) AS pessoas, SUM(CASE WHEN tipo = 'carrinho' THEN 1 ELSE 0 END) AS carrinhos FROM visitas WHERE quando >= ?",
    ).bind(desde).first();
    const pessoas = Number(linha?.pessoas) || 0;
    if (!pessoas) return;
    const carrinhos = Number(linha?.carrinhos) || 0;
    await notificar(env, {
      titulo: `${ICONE.visita} ${pessoas} visita${pessoas === 1 ? '' : 's'} na última hora`,
      texto: carrinhos ? `${carrinhos} colocaram peça no carrinho. Toque para ver o caminho de cada um.` : 'Toque para ver o caminho de cada um.',
      url: './#/acessos',
      tag: 'resumo-visitas',
    });
  } catch (erro) { console.log('resumo de visitas falhou', erro.message); }
}

// ---------- rotas do app ----------

export async function rotaNotificacoes(env, metodo, chave, corpo) {
  if (!env.PEDIDOS) throw new ErroCliente('Falta o KV PEDIDOS.');
  if (metodo === 'GET' && !chave) {
    const [{ publica }, inscricoes, ajustes, ultimoEnvio] = await Promise.all([chavesVapid(env), lerInscricoes(env), lerAjustes(env), env.PEDIDOS.get('push-ultimo-envio', 'json')]);
    return { chavePublica: publica, ajustes, ultimoEnvio, aparelhos: inscricoes.map((i) => ({ aparelho: i.aparelho, criadoEm: i.criadoEm, final: i.endpoint.slice(-12) })) };
  }
  if (metodo === 'POST' && !chave) {
    const i = corpo?.inscricao;
    if (!i || !/^https:\/\//.test(i.endpoint || '') || !i.keys?.p256dh || !i.keys?.auth) throw new ErroCliente('Inscrição inválida.');
    const lista = (await lerInscricoes(env)).filter((x) => x.endpoint !== i.endpoint);
    lista.push({ endpoint: i.endpoint, keys: { p256dh: String(i.keys.p256dh), auth: String(i.keys.auth) }, aparelho: String(corpo.aparelho || 'Aparelho').slice(0, 40), criadoEm: new Date().toISOString() });
    await env.PEDIDOS.put('push-inscricoes', JSON.stringify(lista.slice(-10)));
    return { ok: true, aparelhos: lista.length };
  }
  if (metodo === 'DELETE' && !chave) {
    const lista = (await lerInscricoes(env)).filter((x) => x.endpoint !== corpo?.endpoint);
    await env.PEDIDOS.put('push-inscricoes', JSON.stringify(lista));
    return { ok: true, aparelhos: lista.length };
  }
  if (metodo === 'PUT' && chave === 'ajustes') {
    const atual = await lerAjustes(env);
    const novo = {
      vendas: typeof corpo?.vendas === 'boolean' ? corpo.vendas : atual.vendas,
      carrinhos: typeof corpo?.carrinhos === 'boolean' ? corpo.carrinhos : atual.carrinhos,
      visitas: MODOS_VISITA.includes(corpo?.visitas) ? corpo.visitas : atual.visitas,
    };
    await env.PEDIDOS.put('push-ajustes', JSON.stringify(novo));
    return { ajustes: novo };
  }
  if (metodo === 'POST' && chave === 'teste') {
    const r = await notificar(env, { titulo: `${ICONE.venda} Notificações ligadas`, texto: 'É assim que vai chegar o aviso de venda nova.', url: './#/', tag: 'teste' });
    if (!r.aparelhos) throw new ErroCliente('Nenhum aparelho ativado ainda. Toque em "Ativar notificações" primeiro.');
    return r;
  }
  return null;
}

