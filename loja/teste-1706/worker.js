// Prévia de teste: entrega a página e repassa fotos/fontes da loja no ar (só leitura).
import pagina from './site/index.html';
import logoHd from './site/img/logo-hd.webp';
import contagem from './site/img/contagem.png';
const LOCAIS = { '/img/logo-hd.webp': [logoHd, 'image/webp'], '/img/contagem.png': [contagem, 'image/png'] };
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '/index.html')
      return new Response(pagina, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-cache' } });
    if (LOCAIS[url.pathname]) { const [b, t] = LOCAIS[url.pathname]; return new Response(b, { headers: { 'content-type': t, 'cache-control': 'public, max-age=86400' } }); }
    if (url.pathname === '/api/frete' && req.method === 'POST') {
      const r = await env.API.fetch(new Request('https://loja-paranoia-api.suaparanoia.workers.dev/api/frete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: await req.text() }));
      return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    }
    if (url.pathname === '/api/catalogo' || url.pathname.startsWith('/api/img/')) {
      // workers.dev não chama outro workers.dev da mesma conta (erro 1042): usa a ligação direta com a API.
      const r = await env.API.fetch(new Request('https://loja-paranoia-api.suaparanoia.workers.dev' + url.pathname));
      return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || '', 'cache-control': url.pathname.startsWith('/api/img/') ? 'public, max-age=86400' : 'no-cache' } });
    }
    if (/^\/(img|fonts)\//.test(url.pathname)) {
      const r = await fetch('https://suaparanoia.com.br' + url.pathname, { cf: { cacheEverything: true, cacheTtl: 86400 } });
      return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || '', 'cache-control': 'public, max-age=86400' } });
    }
    return new Response('Não encontrado', { status: 404 });
  }
};
