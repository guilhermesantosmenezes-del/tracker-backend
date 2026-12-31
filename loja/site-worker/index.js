// Serve o site (loja/site) a partir de um KV, para a versão de teste no workers.dev.
// Os arquivos são enviados para o KV por ferramentas/publicar_site_teste.py.
// Na versão final, o site pode ir para o Cloudflare Pages ligado ao GitHub e este Worker deixa de ser usado.
const TIPOS = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8',
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon',
  woff2: 'font/woff2', mp4: 'video/mp4', wav: 'audio/wav',
};
import { lerCatalogo, paginaSeo, montarHtml, sitemap, feedGoogle, ROBOTS, enderecoAntigo } from './seo.js';

const REDIRECIONAR = { '/eu-collection': '/#/eu-collection', '/eu-collection/': '/#/eu-collection' };
// Nome corrigido, endereço mantido: quem digitar o nome certo cai na peça (o link antigo segue valendo).
const APELIDOS = { '/p/garrafa-de-vidro-thirsty-and-miserable': '/p/garrafa-de-vidro-thristy-and-miserable' };

// Endereços de verdade para o Google (/p/<id>, /c/<estilo>, /, sitemap.xml, robots.txt): ver seo.js.
// /p/<id> também é o link curto que o app copia para o Instagram e o WhatsApp (com foto, nome e preço na prévia).
const PAGINA_410 = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Página removida | PARANOIA</title><style>body{background:#222;color:#ebe5d6;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center}a{color:#e8c547}</style></head><body><main><h1>Essa página não existe mais</h1><p>A loja mudou de endereço por dentro. <a href="/">Ver as peças da PARANOIA</a></p></main></body></html>';
const API_PADRAO = 'https://loja-paranoia-api.suaparanoia.workers.dev';

async function paginaComSeo(caminho, env) {
  const [indexHtml, catalogo] = await Promise.all([env.SITE.get('index.html', 'text'), lerCatalogo(env.LOJA_API || API_PADRAO)]);
  if (!indexHtml) return null;
  const seo = paginaSeo(caminho, catalogo);
  if (!seo) return null;
  return new Response(montarHtml(indexHtml, seo), {
    status: seo.status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff' },
  });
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
    if (APELIDOS[url.pathname.replace(/\/+$/, '')]) return Response.redirect(`${url.origin}${APELIDOS[url.pathname.replace(/\/+$/, '')]}`, 301);
    if (REDIRECIONAR[url.pathname]) return Response.redirect(`${url.origin}${REDIRECIONAR[url.pathname]}`, 302);
    if (url.pathname === '/robots.txt') return new Response(ROBOTS, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
    if (url.pathname === '/feed-google.xml') {
      const catalogo = await lerCatalogo(env.LOJA_API || API_PADRAO);
      if (!catalogo) return new Response('Catálogo indisponível', { status: 503 });
      return new Response(feedGoogle(catalogo), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
    }
    if (url.pathname === '/sitemap.xml') {
      const catalogo = await lerCatalogo(env.LOJA_API || API_PADRAO);
      if (!catalogo) return new Response('Catálogo indisponível', { status: 503 });
      return new Response(sitemap(catalogo), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
    }
    // Página inicial, peças e estilos: index.html com título, descrição, dados de produto e o conteúdo já no HTML.
    if (/^\/(index\.html)?$|^\/p\/[^/]+\/?$|^\/c\/[^/]+\/?$/i.test(url.pathname)) {
      const resposta = await paginaComSeo(url.pathname.replace(/\/+$/, '') || '/', env);
      if (resposta) return resposta;
    }
    let caminho = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (caminho === '' || caminho.endsWith('/')) caminho += 'index.html';
    let corpo = await env.SITE.get(caminho, 'arrayBuffer');
    if (!corpo && !caminho.includes('.')) {
      // /painel sem barra: manda para /painel/
      if (await env.SITE.get(`${caminho}/index.html`, 'arrayBuffer')) return Response.redirect(`${url.origin}/${caminho}/`, 301);
    }
    // Links antigos da Nuvemshop: 301 para a peça ou o estilo equivalente (o Google passa a posição para o endereço novo).
    // O que não tem equivalente responde 410 (não existe mais), e o Google tira da busca. Nada vai para a inicial à toa.
    if (!corpo && !/\.(js|css|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json|xml|txt|wav|mp4|map)$/i.test(url.pathname)) {
      const destino = enderecoAntigo(url.pathname, await lerCatalogo(env.LOJA_API || API_PADRAO));
      if (destino) return Response.redirect(`${url.origin}${destino}`, 301);
      return new Response(PAGINA_410, { status: 410, headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=3600' } });
    }
    if (!corpo) return new Response('Página não encontrada', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const ext = caminho.split('.').pop().toLowerCase();
    return new Response(corpo, { headers: { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache(caminho), 'X-Content-Type-Options': 'nosniff' } });
  },
};
