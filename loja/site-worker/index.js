// Serve o site (loja/site) a partir de um KV, para a versão de teste no workers.dev.
// Os arquivos são enviados para o KV por ferramentas/publicar_site_teste.py.
// Na versão final, o site pode ir para o Cloudflare Pages ligado ao GitHub e este Worker deixa de ser usado.
const TIPOS = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8',
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon',
  woff2: 'font/woff2', mp4: 'video/mp4', wav: 'audio/wav',
};
const REDIRECIONAR = { '/eu-collection': '/#/eu-collection', '/eu-collection/': '/#/eu-collection' };

// Link curto de cada peça (o app de gestão copia este link para o Instagram e o WhatsApp): /p/<id>.
// Devolve uma página mínima com as tags de prévia (foto, nome e preço) e manda a pessoa para a peça na loja.
const API_PADRAO = 'https://loja-paranoia-api.suaparanoia.workers.dev';
const escHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function paginaDaPeca(id, url, env) {
  const destino = `${url.origin}/#/p/${encodeURIComponent(id)}`;
  let produto = null;
  try {
    const r = await fetch(`${env.LOJA_API || API_PADRAO}/api/catalogo`, { cf: { cacheTtl: 60 } });
    if (r.ok) produto = (await r.json()).produtos.find((x) => x.id === id) || null;
  } catch { /* sem catálogo: só redireciona */ }
  if (!produto) return Response.redirect(destino, 302);
  const precos = (produto.variantes || []).map((v) => Number(v.preco)).filter((n) => n > 0);
  const preco = precos.length ? Math.min(...precos) : Number(produto.preco) || 0;
  const valor = preco ? preco.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
  const imagem = produto.imagens?.[0] || produto.miniatura || 'img/logo.png';
  const imagemAbs = /^https?:/.test(imagem) ? imagem : `${url.origin}/${imagem.replace(/^\/+/, '')}`;
  const titulo = `${produto.nome} | PARANOIA`;
  const descricao = [valor, 'Estampas autorais, feitas em Minas.'].filter(Boolean).join(' · ');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${escHtml(titulo)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${escHtml(descricao)}">
<meta property="og:type" content="product"><meta property="og:site_name" content="PARANOIA">
<meta property="og:title" content="${escHtml(titulo)}"><meta property="og:description" content="${escHtml(descricao)}">
<meta property="og:image" content="${escHtml(imagemAbs)}"><meta property="og:url" content="${escHtml(`${url.origin}/p/${id}`)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${escHtml(destino)}">
<meta http-equiv="refresh" content="0;url=${escHtml(destino)}">
<style>body{margin:0;background:#222;color:#ebe5d6;font:16px system-ui;display:grid;place-items:center;min-height:100vh}a{color:#e8c547}</style>
</head><body><a href="${escHtml(destino)}">Abrir ${escHtml(produto.nome)}</a>
<script>location.replace(${JSON.stringify(destino)})</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}

function cache(caminho) {
  if (caminho.startsWith('fonts/')) return 'public, max-age=31536000, immutable';
  if (caminho.startsWith('img/')) return 'public, max-age=2592000, stale-while-revalidate=86400';
  return 'public, max-age=0, must-revalidate';
}

export default {
  async fetch(pedido, env) {
    const url = new URL(pedido.url);
    // www.suaparanoia.com.br e http:// -> https://suaparanoia.com.br, num pulo só (301), mantendo a página e os parâmetros.
    const comWww = url.hostname.startsWith('www.');
    if (comWww || (url.protocol === 'http:' && url.hostname !== 'localhost')) {
      const host = comWww ? url.hostname.slice(4) : url.hostname;
      return Response.redirect(`https://${host}${url.pathname}${url.search}`, 301);
    }
    if (REDIRECIONAR[url.pathname]) return Response.redirect(`${url.origin}${REDIRECIONAR[url.pathname]}`, 302);
    const peca = url.pathname.match(/^\/p\/([a-z0-9-]{1,120})\/?$/i);
    if (peca) return paginaDaPeca(peca[1].toLowerCase(), url, env);
    let caminho = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (caminho === '' || caminho.endsWith('/')) caminho += 'index.html';
    let corpo = await env.SITE.get(caminho, 'arrayBuffer');
    if (!corpo && !caminho.includes('.')) {
      // /painel sem barra: manda para /painel/
      if (await env.SITE.get(`${caminho}/index.html`, 'arrayBuffer')) return Response.redirect(`${url.origin}/${caminho}/`, 301);
    }
    // Links antigos da Nuvemshop (/produtos/..., /camisetas/...) caem na página inicial em vez de dar erro.
    if (!corpo && !/\.[a-z0-9]+$/i.test(url.pathname)) return Response.redirect(`${url.origin}/`, 302);
    if (!corpo) return new Response('Página não encontrada', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const ext = caminho.split('.').pop().toLowerCase();
    return new Response(corpo, { headers: { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache(caminho), 'X-Content-Type-Options': 'nosniff' } });
  },
};
