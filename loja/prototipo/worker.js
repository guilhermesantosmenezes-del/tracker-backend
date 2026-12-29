// Protótipo da PARANOIA (paranoia-prototipo.suaparanoia.workers.dev): home e página de produto em cena.
// Só leitura: catálogo, fotos e cotação de frete. Nada aqui compra, cobra, cadastra ou conta visita.
import pagina from './index.html';
import appJs from './app.js.txt';
import heroJs from './hero.js.txt';
import appCss from './app.css';
import heroCss from './hero.css';
import logoHd from './logo-hd.webp';
import contagem from './contagem.png';

const JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8';
const LOCAIS = { '/app.js': [appJs, JS], '/hero.js': [heroJs, JS], '/app.css': [appCss, CSS], '/hero.css': [heroCss, CSS], '/img/logo-hd.webp': [logoHd, 'image/webp'], '/contagem.png': [contagem, 'image/png'] };
const LIVRE = (m, c) => (m === 'GET' && (c === '/api/catalogo' || c.startsWith('/api/img/'))) || (m === 'POST' && c === '/api/frete');

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const c = url.pathname;
    if (c.startsWith('/api/')) {
      if (!LIVRE(req.method, c)) return new Response(JSON.stringify({ erro: 'Protótipo: só leitura.' }), { status: 403, headers: { 'content-type': 'application/json' } });
      const r = await env.API.fetch(new Request(`https://loja-paranoia-api.suaparanoia.workers.dev${c}${url.search}`, { method: req.method, headers: { 'content-type': 'application/json' }, body: req.method === 'POST' ? await req.text() : undefined }));
      return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || '', 'cache-control': c.startsWith('/api/img/') ? 'public, max-age=86400' : 'no-cache' } });
    }
    if (LOCAIS[c]) { const [b, t] = LOCAIS[c]; return new Response(b, { headers: { 'content-type': t, 'cache-control': 'no-cache' } }); }
    if (!/\.[a-z0-9]+$/i.test(c)) return new Response(pagina, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-cache' } });
    const r = await fetch(`https://suaparanoia.com.br${c}`, { cf: { cacheEverything: true, cacheTtl: 3600 } });
    return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || '', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
  },
};
