// SEO da loja: páginas que o Google consegue ler sem rodar o JavaScript.
// A loja é uma página só (rotas com #), e o Google não trata #/p/... como páginas separadas.
// Por isso o Worker serve endereços de verdade, montados a partir do catálogo editado no app:
//   /p/<id>      página de cada peça (título, descrição, fotos, preço e dados de produto para o Google)
//   /c/<estilo>  camisetas, moletons, manga longa e acessórios
//   /            página inicial com a lista de todas as peças
//   /sitemap.xml e /robots.txt
// O HTML é o mesmo index.html da loja, com o <head> e o <main> preenchidos. Quando o JavaScript carrega,
// a loja desenha a página por cima, como sempre. Produto novo cadastrado no app entra sozinho.
import { comPromocao, textoComGramaturas, nomeParaBusca, textoDaFoto, descricaoAutomatica, temOversized, tituloParaBusca, fotosDaVariacao } from '../site/js/frete-calc.js';

export const SITE = 'https://suaparanoia.com.br';
const MARCA = 'PARANOIA';
const INSTAGRAM = 'https://www.instagram.com/sua.paranoia/';

export const CATEGORIAS = {
  camiseta: { nome: 'Camisetas', titulo: 'Camisetas oversized e básicas com estampas autorais', texto: 'Camisetas oversized e básicas com estampas autorais, em 100% algodão fio penteado: oversized em malha 240 g, básica em 180 g. Streetwear com raiz no skate e no hardcore, feito em Minas, com envio para todo o Brasil.' },
  oversized: { nome: 'Camisetas oversized', titulo: 'Camisetas oversized com estampas autorais', texto: 'Camisetas oversized PARANOIA: corte largo, malha 240 g de 100% algodão fio penteado e gola canelada em ribana, com estampas grandes nas costas. Streetwear com raiz no skate e no hardcore, feito em Minas, com envio para todo o Brasil.', filtro: temOversized },
  moletom: { nome: 'Moletons', titulo: 'Moletons oversized com estampas autorais', texto: 'Moletons oversized de algodão flanelado, com estampas autorais nas costas e nas mangas. Feitos em Minas, com envio para todo o Brasil.' },
  'manga-longa': { nome: 'Manga longa', titulo: 'Camisetas manga longa com estampas autorais', texto: 'Camisetas de manga longa com estampas autorais, em 100% algodão fio penteado. Feitas em Minas, com envio para todo o Brasil.' },
  acessorio: { nome: 'Acessórios', titulo: 'Acessórios: bolsas, ecobags, copos, garrafas e cinzeiros', texto: 'Acessórios PARANOIA: bolsas de crochê, ecobags, copos, garrafas de vidro, cinzeiros, isqueiros, palhetas e chaveiros. Envio para todo o Brasil.' },
};
const TITULO_HOME = 'PARANOIA: camisetas oversized com estampas autorais';
const DESCRICAO_HOME = 'PARANOIA. bad days, todos os dias. Camisetas oversized e básicas, moletons e acessórios com estampas autorais, de skate e hardcore, feitos em Minas. Envio para todo o Brasil.';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const textoLimpo = (t) => String(t ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const resumo = (t, max = 158) => {
  const s = textoLimpo(t);
  if (s.length <= max) return s;
  const corte = s.slice(0, max - 1);
  return `${corte.slice(0, corte.lastIndexOf(' ') > 80 ? corte.lastIndexOf(' ') : corte.length).replace(/[,.;:\s]+$/, '')}…`;
};
const absoluta = (src) => (/^https?:/.test(src || '') ? src : `${SITE}/${String(src || 'img/logo.png').replace(/^\/+/, '')}`);
// JSON dentro de <script>: sem "</" para não fechar a tag antes da hora.
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const real = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const ehEuropa = (p) => p?.colecao === 'europa';
// Peças que entram no Google: tudo da loja do Brasil. A Europe Collection é página oculta (fora do Google).
export const indexavel = (p) => p && !ehEuropa(p) && !p.oculto;

const aVenda = (p, v) => !!v && !!v.disponivel && !p.esgotado && !p.em_breve && (v.estoque == null || v.estoque > 0);
const nomeDaPeca = nomeParaBusca;

let catalogoGuardado = null;
export async function lerCatalogo(api) {
  // Guarda por 2 minutos na memória do Worker e 5 no cache da Cloudflare: o app salva, o Google vê logo.
  if (catalogoGuardado && Date.now() - catalogoGuardado.em < 120000) return catalogoGuardado.dados;
  try {
    const r = await fetch(`${api}/api/catalogo`, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!r.ok) throw new Error(String(r.status));
    const dados = await r.json();
    dados.produtos = (dados.produtos || []).map(comPromocao);
    catalogoGuardado = { em: Date.now(), dados };
    return dados;
  } catch {
    return catalogoGuardado?.dados || null;
  }
}

// Peça da loja antiga da Nuvemshop: /produtos/camiseta-reign-in-hell-2bghf/ -> camiseta-reign-in-hell.
export function pecaDaNuvemshop(catalogo, slug) {
  const s = String(slug || '').toLowerCase().replace(/\/+$/, '');
  if (!s || !catalogo) return null;
  const lista = catalogo.produtos || [];
  const porUrl = lista.find((p) => p.url_nuvemshop && p.url_nuvemshop.replace(/\/+$/, '').split('/').pop().toLowerCase() === s);
  if (porUrl) return porUrl;
  const semSufixo = s.replace(/-[a-z0-9]{4,6}$/, '');
  return lista.find((p) => p.id === s) || lista.find((p) => p.id === semSufixo) || null;
}

// Categoria antiga da Nuvemshop (/camisetas/, /hoodie/, /acessorios/...) -> estilo novo.
export function categoriaAntiga(caminho) {
  const c = caminho.toLowerCase();
  if (/manga|long-?sleeve/.test(c)) return 'manga-longa';
  if (/oversized|box-?tee/.test(c)) return 'oversized';
  if (/camis|t-?shirt|tee/.test(c)) return 'camiseta';
  if (/moletom|moleton|hoodie|sweat|blusa/.test(c)) return 'moletom';
  if (/acess|accessor|bolsa|bag|copo|caneca|garrafa|cinzeiro|isqueiro|palheta|chaveiro|bone|hat/.test(c)) return 'acessorio';
  return '';
}

// Endereço antigo da Nuvemshop -> endereço novo (301), ou null = não existe mais (410).
// Cobre a versão em inglês (/en/...), peças (/produtos/<slug>/, /products/...), categorias e páginas fixas.
const PAGINAS_ANTIGAS = [
  [/^(contato|contact|contacto|fale-conosco|quem-somos|sobre|sobre-nos|about(-us)?|nossa-historia)$/, '/#/sobre'],
  [/^(politica-de-privacidade|privacidade|privacy(-policy)?)$/, '/#/privacidade'],
  [/^(termos(-de-uso)?|terms(-of-service|-and-conditions)?)$/, '/#/termos'],
  [/^(trocas?(-e-devolu[cç][oõ]es)?|politica-de-trocas?.*|devolu.*|returns?.*|exchanges?.*|refund.*)$/, '/#/trocas'],
  [/^(account|conta|minha-conta|login|register|cadastro)(\/.*)?$/, '/#/conta'],
  [/^(cart|carrinho|comprar)$/, '/#/carrinho'],
  [/^(eu-?collection|europe-?collection|europecollection|europa)(\/.*)?$/, '/eu-collection'],
  [/^(produtos|products|productos|loja|shop|store|todos|all|catalogo|novidades|lancamentos|new)$/, '/'],
];
export function enderecoAntigo(pathname, catalogo) {
  let c = decodeURIComponent(pathname).toLowerCase().replace(/^\/+|\/+$/g, '').replace(/\.html?$/, '');
  c = c.replace(/^(en|es|pt|pt-br|en-us)(\/|$)/, '').replace(/^pages?\//, '');
  if (!c) return '/';
  const peca = c.match(/^(produtos|products|productos|produto|product)\/([^/]+)$/);
  if (peca) {
    const p = pecaDaNuvemshop(catalogo, peca[2]);
    if (p) return `/p/${p.id}`;
    const estilo = categoriaAntiga(peca[2]);
    return estilo ? `/c/${estilo}` : null;
  }
  for (const [re, destino] of PAGINAS_ANTIGAS) if (re.test(c)) return destino;
  const ultimo = c.split('/').pop();
  const p = ultimo && pecaDaNuvemshop(catalogo, ultimo);
  if (p) return `/p/${p.id}`;
  const estilo = c.split('/').reverse().map(categoriaAntiga).find(Boolean);
  return estilo ? `/c/${estilo}` : null;
}

function dadosDaPeca(p) {
  const url = `${SITE}/p/${p.id}`;
  const precos = (p.variantes || []).filter((v) => aVenda(p, v)).map((v) => Number(v.preco)).filter((n) => n > 0);
  const todos = (p.variantes || []).map((v) => Number(v.preco)).filter((n) => n > 0);
  const preco = precos.length ? Math.min(...precos) : todos.length ? Math.min(...todos) : Number(p.preco) || 0;
  const disponibilidade = p.em_breve ? 'https://schema.org/PreOrder' : precos.length ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const descricao = textoLimpo(textoComGramaturas(p, p.descricao)) || textoLimpo(descricaoAutomatica(p));
  const categoria = CATEGORIAS[p.categoria];
  const cores = (p.opcoes || []).find((o) => /^cor/i.test(o.nome))?.valores || [];
  const tamanhos = (p.opcoes || []).find((o) => /tamanho/i.test(o.nome))?.valores || [];
  const produto = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: nomeDaPeca(p),
    description: descricao.slice(0, 4900),
    sku: p.id,
    url,
    image: (p.imagens || []).slice(0, 8).map(absoluta),
    brand: { '@type': 'Brand', name: MARCA },
    ...(categoria ? { category: categoria.nome } : {}),
    ...(cores.length ? { color: cores.join(', ') } : {}),
    ...(tamanhos.length ? { size: tamanhos.join(', ') } : {}),
    ...(p.peso_kg ? { weight: { '@type': 'QuantitativeValue', value: p.peso_kg, unitCode: 'KGM' } } : {}),
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'BRL',
      price: preco.toFixed(2),
      availability: disponibilidade,
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: MARCA },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'BR',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'BR' },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 5, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 12, unitCode: 'DAY' },
        },
      },
    },
  };
  return { url, preco, descricao, produto };
}

function migalhas(itens) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: itens.map(([nome, url], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: url })),
  };
}

function cardsHtml(lista) {
  return `<ul class="seo-lista">${lista.map((p) => `<li><a href="/p/${esc(p.id)}"><img src="${esc(p.miniatura || p.imagens?.[0] || '')}" alt="${esc(nomeDaPeca(p))}" width="240" height="300" loading="lazy"><span>${esc(nomeDaPeca(p))}</span></a></li>`).join('')}</ul>`;
}
const navCategorias = () => `<nav class="seo-nav" aria-label="Categorias">${Object.entries(CATEGORIAS).map(([id, c]) => `<a href="/c/${id}">${esc(c.nome)}</a>`).join(' · ')}</nav>`;

// Monta { head, corpo, status } para o caminho pedido; null = página que não é do SEO.
export function paginaSeo(caminho, catalogo) {
  const lista = (catalogo?.produtos || []).filter(indexavel);
  const peca = caminho.match(/^\/p\/([a-z0-9-]{1,120})\/?$/i);
  if (peca) {
    const p = (catalogo?.produtos || []).find((x) => x.id === peca[1].toLowerCase());
    if (!p) return { status: 404, head: `<title>Página não encontrada | ${MARCA}</title><meta name="robots" content="noindex">`, corpo: '' };
    const { url, preco, descricao, produto } = dadosDaPeca(p);
    const nome = nomeDaPeca(p);
    const cat = CATEGORIAS[p.categoria];
    const titulo = `${tituloParaBusca(p)} | ${MARCA}`;
    const desc = resumo(`${descricao}${preco ? ` ${real(preco)}.` : ''}`);
    const imagem = absoluta(p.imagens?.[0] || p.miniatura);
    const head = `<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${ehEuropa(p) ? '<meta name="robots" content="noindex, nofollow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta property="og:type" content="product"><meta property="og:site_name" content="${MARCA}"><meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(imagem)}">
${preco ? `<meta property="product:price:amount" content="${preco.toFixed(2)}"><meta property="product:price:currency" content="BRL">` : ''}
<meta name="twitter:card" content="summary_large_image">
${ehEuropa(p) ? '' : jsonLd(produto)}
${ehEuropa(p) ? '' : jsonLd(migalhas([['Início', `${SITE}/`], ...(cat ? [[cat.nome, `${SITE}/c/${p.categoria}`]] : []), [nome, url]]))}`;
    const destaques = (p.destaques || []).filter((d) => Array.isArray(d) && d[0]);
    const corpo = `<article class="seo-peca">
<nav class="seo-nav" aria-label="Você está em"><a href="/">Início</a>${cat ? ` › <a href="/c/${esc(p.categoria)}">${esc(cat.nome)}</a>` : ''}</nav>
<h1>${esc(nome)}</h1>
${p.imagens?.[0] ? `<img src="${esc(p.imagens[0])}" alt="${esc(textoDaFoto(p, p.imagens[0], 0))}" width="960" height="1200" fetchpriority="high">` : ''}
${preco ? `<p class="seo-preco">${esc(real(preco))}</p>` : ''}
<p>${esc(descricao)}</p>
${destaques.length ? `<ul>${destaques.map(([t, x]) => `<li><strong>${esc(textoComGramaturas(p, t))}</strong>${x ? `: ${esc(textoComGramaturas(p, x))}` : ''}</li>`).join('')}</ul>` : ''}
${(p.ficha_tecnica || []).length ? `<ul>${p.ficha_tecnica.map((l) => `<li>${esc(textoComGramaturas(p, l))}</li>`).join('')}</ul>` : ''}
${(p.imagens || []).slice(1, 12).map((src, i) => `<img src="${esc(src)}" alt="${esc(textoDaFoto(p, src, i + 1))}" width="960" height="1200" loading="lazy">`).join('')}
</article>`;
    return { status: 200, head, corpo };
  }

  const estilo = caminho.match(/^\/c\/([a-z-]{1,40})\/?$/i);
  if (estilo) {
    const id = estilo[1].toLowerCase();
    const cat = CATEGORIAS[id];
    if (!cat) return { status: 404, head: `<title>Página não encontrada | ${MARCA}</title><meta name="robots" content="noindex">`, corpo: '' };
    const daqui = lista.filter((p) => (cat.filtro ? cat.filtro(p) : p.categoria === id));
    const url = `${SITE}/c/${id}`;
    const titulo = `${cat.titulo} | ${MARCA}`;
    const head = `<title>${esc(titulo)}</title>
<meta name="description" content="${esc(resumo(cat.texto))}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="${MARCA}"><meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(cat.texto)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${SITE}/img/capa/capa-computador.webp">
${jsonLd(migalhas([['Início', `${SITE}/`], [cat.nome, url]]))}
${jsonLd({ '@context': 'https://schema.org', '@type': 'ItemList', name: cat.nome, itemListElement: daqui.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/p/${p.id}`, name: nomeDaPeca(p) })) })}`;
    const corpo = `<section class="seo-pagina">${navCategorias()}<h1>${esc(cat.nome)}</h1><p>${esc(cat.texto)}</p>${cardsHtml(daqui)}</section>`;
    return { status: 200, head, corpo };
  }

  if (caminho === '/' || caminho === '/index.html') {
    const head = `<title>${esc(TITULO_HOME)}</title>
<meta name="description" content="${esc(DESCRICAO_HOME)}">
<link rel="canonical" href="${SITE}/">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="${MARCA}"><meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(TITULO_HOME)}"><meta property="og:description" content="${esc(DESCRICAO_HOME)}">
<meta property="og:url" content="${SITE}/"><meta property="og:image" content="${SITE}/img/capa/capa-computador.webp">
<meta name="twitter:card" content="summary_large_image">
${jsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'OnlineStore', '@id': `${SITE}/#loja`, name: MARCA, url: `${SITE}/`, logo: `${SITE}/img/logo.png`,
        email: 'contato@suaparanoia.com.br', telephone: '+55-31-99871-7209', taxID: '52.045.305/0001-13', sameAs: [INSTAGRAM],
        address: { '@type': 'PostalAddress', streetAddress: 'Rua Farmacêutico Antônio Vieira Duarte Lanna, 12', addressLocality: 'Ponte Nova', addressRegion: 'MG', postalCode: '35430-205', addressCountry: 'BR' },
      },
      { '@type': 'WebSite', '@id': `${SITE}/#site`, name: MARCA, url: `${SITE}/`, inLanguage: 'pt-BR', publisher: { '@id': `${SITE}/#loja` } },
    ],
  })}`;
    const corpo = `<section class="seo-pagina"><h1>${MARCA}: camisetas oversized, moletons e acessórios com estampas autorais</h1><p>${esc(DESCRICAO_HOME)}</p>${navCategorias()}${cardsHtml(lista)}</section>`;
    return { status: 200, head, corpo };
  }
  return null;
}

// Põe o SEO dentro do index.html da loja: troca título, descrição e og:*, e preenche o <main>.
// <base href="/"> faz css/, js/ e img/ funcionarem em /p/... e /c/...
export function montarHtml(indexHtml, { head, corpo }) {
  const limpo = indexHtml
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+(name="description"|property="og:[^"]+"|name="robots"|name="twitter:[^"]+")[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  return limpo
    .replace(/<meta charset="utf-8">/i, (m) => `${m}\n  <base href="/">\n  ${head.trim().replace(/\n/g, '\n  ')}`)
    .replace(/<main id="conteudo"([^>]*)><\/main>/i, (_, attrs) => `<main id="conteudo"${attrs}>${corpo}</main>`);
}

export function sitemap(catalogo) {
  const lista = (catalogo?.produtos || []).filter(indexavel);
  const hoje = (catalogo?.atualizadoEm ? new Date(catalogo.atualizadoEm) : new Date());
  const data = Number.isNaN(hoje.getTime()) ? '' : hoje.toISOString().slice(0, 10);
  const lastmod = data ? `<lastmod>${data}</lastmod>` : '';
  const urls = [
    `<url><loc>${SITE}/</loc>${lastmod}</url>`,
    ...Object.entries(CATEGORIAS).filter(([c, cat]) => lista.some((p) => (cat.filtro ? cat.filtro(p) : p.categoria === c))).map(([c]) => c).map((c) => `<url><loc>${SITE}/c/${c}</loc>${lastmod}</url>`),
    ...lista.map((p) => `<url><loc>${SITE}/p/${esc(p.id)}</loc>${lastmod}${(p.imagens || []).slice(0, 12).map((src) => `<image:image><image:loc>${esc(absoluta(src))}</image:loc></image:image>`).join('')}</url>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`;
}

// Feed de produtos para o Google Merchant Center (aba Compras grátis): /feed-google.xml, RSS 2.0 com g:.
// Um item por variação à venda (tamanho, cor, modelo), agrupados por peça (item_group_id). Atualiza sozinho com o app.
// Categoria do Google só para roupas (camisetas = Shirts & Tops); nos acessórios o Google escolhe sozinho.
const CATEGORIA_GOOGLE = { camiseta: 'Apparel & Accessories > Clothing > Shirts & Tops', 'manga-longa': 'Apparel & Accessories > Clothing > Shirts & Tops', moletom: 'Apparel & Accessories > Clothing' };
export function feedGoogle(catalogo) {
  const lista = (catalogo?.produtos || []).filter(indexavel).filter((p) => !p.em_breve);
  const tag = (n, v) => (v === '' || v == null ? '' : `<g:${n}>${esc(v)}</g:${n}>`);
  const itens = [];
  for (const p of lista) {
    const opcoes = p.opcoes || [];
    const idx = (re) => opcoes.findIndex((o) => re.test(o.nome));
    const [iTam, iCor, iMod] = [idx(/tamanho/i), idx(/^(cor|estampa)/i), idx(/modelo/i)];
    const descricao = (textoLimpo(textoComGramaturas(p, p.descricao)) || textoLimpo(descricaoAutomatica(p))).slice(0, 4900);
    const roupa = p.categoria !== 'acessorio';
    const categoriaGoogle = CATEGORIA_GOOGLE[p.categoria] || '';
    for (const v of p.variantes || []) {
      const valores = v.valores || [];
      const fotos = (fotosDaVariacao(p, valores) || []).filter(Boolean);
      const imagens = [...new Set([...fotos, ...(p.imagens || [])])].map(absoluta);
      if (!imagens.length || !(Number(v.preco) > 0)) continue;
      const modelo = iMod >= 0 ? valores[iMod] : '';
      const cor = iCor >= 0 ? valores[iCor] : '';
      const titulo = [nomeDaPeca(p), modelo && !nomeDaPeca(p).toLowerCase().includes(modelo.toLowerCase()) ? modelo : '', cor, iTam >= 0 ? `Tamanho ${valores[iTam]}` : ''].filter(Boolean).join(' - ');
      const de = Number(v.preco_de) > Number(v.preco) ? Number(v.preco_de) : 0;
      itens.push(`<item>${[
        tag('id', `${p.id.slice(0, Math.max(10, 49 - String(v.id).length))}-${v.id}`), tag('item_group_id', p.id), tag('title', titulo.slice(0, 150)), tag('description', descricao),
        tag('link', `${SITE}/p/${p.id}?variante=${encodeURIComponent(v.id)}`), tag('canonical_link', `${SITE}/p/${p.id}`), tag('image_link', imagens[0]), ...imagens.slice(1, 11).map((u) => tag('additional_image_link', u)),
        tag('availability', aVenda(p, v) ? 'in_stock' : 'out_of_stock'),
        tag('price', `${(de || Number(v.preco)).toFixed(2)} BRL`), de ? tag('sale_price', `${Number(v.preco).toFixed(2)} BRL`) : '',
        tag('brand', MARCA), tag('identifier_exists', 'no'), tag('condition', 'new'), tag('google_product_category', categoriaGoogle),
        tag('product_type', CATEGORIAS[p.categoria]?.nome || 'Acessórios'),
        roupa ? tag('gender', 'unisex') : '', roupa ? tag('age_group', 'adult') : '',
        roupa && iTam >= 0 ? tag('size', valores[iTam]) : '', roupa ? tag('size_system', 'BR') : '', cor ? tag('color', cor.slice(0, 100)) : '',
        tag('material', roupa ? (p.categoria === 'moletom' ? 'algodão flanelado' : 'algodão') : ''),
        tag('shipping_weight', p.peso_kg ? `${p.peso_kg} kg` : ''),
      ].join('')}</item>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${MARCA}</title><link>${SITE}/</link><description>Produtos da loja ${MARCA}</description>\n${itens.join('\n')}\n</channel></rss>\n`;
}

export const ROBOTS = `User-agent: *
Allow: /
Disallow: /painel/
Disallow: /api/

Sitemap: ${SITE}/sitemap.xml
`;
