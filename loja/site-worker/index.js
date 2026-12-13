// Serve o site (loja/site) a partir de um KV, para a versão de teste no workers.dev.
// Os arquivos são enviados para o KV por ferramentas/publicar_site_teste.py.
// Na versão final, o site pode ir para o Cloudflare Pages ligado ao GitHub e este Worker deixa de ser usado.
const TIPOS = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8',
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon',
  woff2: 'font/woff2', mp4: 'video/mp4',
};
const REDIRECIONAR = { '/eu-collection': '/#/eu-collection', '/eu-collection/': '/#/eu-collection' };

function cache(caminho) {
  if (caminho.startsWith('fonts/')) return 'public, max-age=31536000, immutable';
  if (caminho.startsWith('img/')) return 'public, max-age=2592000, stale-while-revalidate=86400';
  return 'public, max-age=0, must-revalidate';
}

export default {
  async fetch(pedido, env) {
    const url = new URL(pedido.url);
    // www.suaparanoia.com.br -> suaparanoia.com.br (um endereço só, bom para o Google e para os links dos e-mails).
    if (url.hostname.startsWith('www.')) return Response.redirect(`${url.protocol}//${url.hostname.slice(4)}${url.pathname}${url.search}${url.hash}`, 301);
    if (REDIRECIONAR[url.pathname]) return Response.redirect(`${url.origin}${REDIRECIONAR[url.pathname]}`, 302);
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
