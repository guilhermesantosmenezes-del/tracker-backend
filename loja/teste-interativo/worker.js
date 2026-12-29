// Prévia de teste (paranoia-teste.suaparanoia.workers.dev): a loja inteira com o visual novo.
// Os arquivos mudados (index.html, js/loja.js, js/teste.js, css/teste.css) vão embutidos aqui;
// o resto (css, js, fotos, fontes, sons) vem da loja no ar. Da API só passa o que é leitura:
// nada aqui cria pedido, cobrança, cadastro, carrinho salvo nem visita na loja de verdade.
import pagina from './loja/index.html';
import lojaJs from './loja/js/loja.js.txt';
import testeJs from './loja/js/teste.js.txt';
import testeCss from './loja/css/teste.css';
import logoHd from './site/img/logo-hd.webp';
import contagem from './site/img/contagem.png';
import recortes from './recortes.js';

const JS = 'text/javascript; charset=utf-8';
const LOCAIS = {
  '/js/loja.js': [lojaJs, JS],
  '/js/teste.js': [testeJs, JS],
  '/css/teste.css': [testeCss, 'text/css; charset=utf-8'],
  '/img/logo-hd.webp': [logoHd, 'image/webp'],
  '/img/contagem.png': [contagem, 'image/png'],
};
// Só leitura: catálogo, fotos, configuração pública, Instagram e cotação de frete.
const API_LIVRE = (metodo, caminho) => (metodo === 'GET' && (caminho === '/api/catalogo' || caminho === '/api/config' || caminho === '/api/instagram' || caminho.startsWith('/api/img/')))
  || (metodo === 'POST' && caminho === '/api/frete');
const AVISO = 'Isto é só a prévia de teste: aqui não dá para pagar, entrar na conta nem salvar nada. Para comprar de verdade, use suaparanoia.com.br.';
const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const caminho = url.pathname;
    if (caminho.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
      if (caminho === '/api/visita') return new Response(null, { status: 204 }); // visitas do teste não contam
      if (!API_LIVRE(req.method, caminho)) return json({ erro: AVISO }, 403);
      const r = await env.API.fetch(new Request(`https://loja-paranoia-api.suaparanoia.workers.dev${caminho}${url.search}`, {
        method: req.method, headers: { 'content-type': req.headers.get('content-type') || 'application/json' }, body: req.method === 'POST' ? await req.text() : undefined,
      }));
      return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || '', 'cache-control': caminho.startsWith('/api/img/') ? 'public, max-age=86400' : 'no-cache' } });
    }
    if (recortes[caminho]) return new Response(recortes[caminho], { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=86400' } });
    if (LOCAIS[caminho]) { const [b, t] = LOCAIS[caminho]; return new Response(b, { headers: { 'content-type': t, 'cache-control': 'no-cache' } }); }
    // Páginas (/, /p/<peça>, /c/<estilo>, /eu-collection...): sempre o index.html do teste.
    if (!/\.[a-z0-9]+$/i.test(caminho) || caminho === '/index.html')
      return new Response(pagina, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-cache' } });
    if (caminho.startsWith('/painel')) return new Response('Não existe no teste', { status: 404 });
    const r = await fetch(`https://suaparanoia.com.br${caminho}${url.search}`, { cf: { cacheEverything: true, cacheTtl: 3600 } });
    return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || '', 'cache-control': 'public, max-age=3600' } });
  },
};
