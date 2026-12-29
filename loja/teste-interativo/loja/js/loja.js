// Loja PARANOIA: vitrine, produto, carrinho e checkout em uma página só.
// Os dados vêm de produtos.json; o frete e o pagamento passam pelo servidor (window.LOJA_API).
// Sem servidor, a loja funciona em modo demonstração (frete por tabela, sem cobrança).

import {
  limparCep, freteBrasilTabela, freteInternacionalTabela, freteEuropaTabela, somarEnvioDoBrasil, calcularCarrinho, aplicarFreteGratis, comRetirada, moedaDoPais, janelaDeEntrega, janelaDoPrazo, acharVariante, destaquesFrete, precosDoBrinde, temGramatura, textoComGramaturas, GRAMATURAS, comPromocao, percentualPromocao, ordenarPorCadastro, fotoDaVariacao, fotosDaVariacao, textoDaFoto, nomeParaBusca, descricaoAutomatica, temOversized, tituloParaBusca, normalizarCupom, textoCupom, CATEGORIAS_CUPOM } from './frete-calc.js?v=1798260000';
import { iniciarCaptura } from './captura.js?v=2';
import { abrirPagamento } from './pagamento.js?v=3';
import { aplicarIdioma, quandoTrocarIdioma, textosSemTraducao } from './ingles.js?v=1798260000';
import { bandeiras, BANDEIRAS_BR, BANDEIRAS_EXTERIOR, TODAS } from './bandeiras.js';
import { heroHtml, iniciarHero, pararHero, nomeGrande, giganteLinha, voarContagem, RECORTES } from './teste.js?v=T6';

const API = (window.LOJA_API || '').replace(/\/$/, '');
const MODO_DEMO = !API;
// Prévia dentro do app (tela Layout): não conta visita, não abre popup e redesenha a home a cada mudança.
const PREVIA = new URLSearchParams(location.search).has('previa') && window.parent !== window;
const CHAVE_CARRINHO = 'paranoia-carrinho-v2';
const CHAVE_BRINDE = 'paranoia-brinde';

const PAISES = [
  ['BR', 'Brasil'], ['AR', 'Argentina'], ['CL', 'Chile'], ['UY', 'Uruguai'], ['PY', 'Paraguai'], ['CO', 'Colômbia'], ['PE', 'Peru'],
  ['US', 'Estados Unidos'], ['CA', 'Canadá'], ['MX', 'México'], ['PT', 'Portugal'], ['ES', 'Espanha'], ['FR', 'França'],
  ['DE', 'Alemanha'], ['IT', 'Itália'], ['GB', 'Reino Unido'], ['IE', 'Irlanda'], ['NL', 'Holanda'], ['BE', 'Bélgica'],
  ['CH', 'Suíça'], ['SE', 'Suécia'], ['NO', 'Noruega'], ['DK', 'Dinamarca'], ['PL', 'Polônia'], ['JP', 'Japão'], ['AU', 'Austrália'],
];

const estado = { malha: {}, qualidadePorModelo: {}, fichaPorModelo: {}, produtos: [], regras: {}, qualidade: [], tabelaFrete: null, carrinho: lerCarrinho(), brinde: lerBrinde(), freteCheckout: null, cepProduto: '' };
const $conteudo = document.getElementById('conteudo');

// ---------- utilidades ----------

const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dinheiro = (v, moeda = 'BRL') => (moeda === 'BRL' ? brl(v) : v.toLocaleString(moeda === 'EUR' ? 'pt-PT' : 'en-US', { style: 'currency', currency: moeda }));
const parcelas = () => estado.regras.parcelas_sem_juros || 1;
const diasProducao = () => estado.regras.dias_producao || 5;
const avisoProducao = () => `<strong>Inclui até ${diasProducao()} dias úteis de produção.</strong> Cada peça é feita depois que o pagamento é confirmado, e só então vai para o envio. As datas abaixo já contam a produção.`;
const pctPix = () => estado.regras.desconto_pix_percentual || 0;
const precoPix = (v) => v * (1 - pctPix() / 100);
const linkZap = (texto) => `https://wa.me/${estado.regras.whatsapp}?text=${encodeURIComponent(texto)}`;
// Link "#/avise-drop" escolhido no app: abre o WhatsApp da loja com o pedido de aviso do próximo drop.
const AVISE_DROP = '#/avise-drop';
const linkDoApp = (link) => (link === AVISE_DROP ? linkZap('Quero ser avisado no WhatsApp quando sair o próximo drop da PARANOIA.') : link);
const abreFora = (link) => (link === AVISE_DROP ? ' target="_blank" rel="noopener"' : '');
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Valores como "Preta/ Estampa Rosa" (vindos da Nuvemshop) aparecem como "Preta / Estampa Rosa".
const bonito = (t) => String(t ?? '').replace(/\s*\/\s*/g, ' / ');
// Versão pequena da foto: "-p.webp" nas fotos da loja, "-p" nas enviadas pelo app (o servidor cai na grande se não houver).
const pequena = (src = '') => (src.startsWith('/img/recorte/') ? src : /\/api\/img\/[a-z0-9]+$/.test(src) ? `${src}-p` : src.endsWith('-p.webp') ? src : src.replace(/\.webp$/, '-p.webp'));
const produtoPorId = (id) => estado.produtos.find((p) => p.id === id);

// Contador de acessos do app de gestão: só a página, a origem e um número sorteado para esta
// visita, que some quando a aba fecha (nada de IP, nome, e-mail ou cookie).
// Quem toca em "Não contar" no aviso de privacidade não é contado.
const CHAVE_PRIVACIDADE = 'paranoia-privacidade';
// Guilherme pediu (13/12) para tirar o aviso com "Ok / Não contar": o contador liga sozinho.
// Para voltar com o aviso, troque para true.
const PEDIR_OK_DO_CONTADOR = false;
function escolhaDoContador() {
  // Sem o aviso (decisão do Guilherme, 13/12/2026): todo visitante tem número fixo, inclusive quem
  // tinha tocado em "Não contar" antes. A página de privacidade explica o que é guardado (sem IP).
  // Só quem pede na página de privacidade ("Não contar minhas visitas", direito de oposição da LGPD) fica de fora.
  let escolha = null;
  try { escolha = localStorage.getItem(CHAVE_PRIVACIDADE); } catch { return PEDIR_OK_DO_CONTADOR ? null : 'sim'; }
  if (!PEDIR_OK_DO_CONTADOR) return escolha === 'nao-pagina' ? 'nao' : 'sim';
  return escolha;
}
function registrar(tipo, pagina) {
  if (MODO_DEMO || PREVIA || !navigator.sendBeacon) return;
  const escolha = escolhaDoContador();
  if (escolha === 'nao') return;
  // Antes da escolha no aviso, a visita já conta na hora, mas só com o número desta aba (anônimo).
  // Se a pessoa tocar em "Não contar", o servidor apaga o que esta visita enviou.
  const sorteio = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  // "s": número desta visita (some quando a aba fecha).
  let s = sessionStorage.getItem('paranoia-visita');
  if (!s) { s = sorteio(); sessionStorage.setItem('paranoia-visita', s); }
  // "v": número fixo deste navegador, só para quem tocou em "Ok". Faz a pessoa aparecer
  // como o mesmo visitante (0001) quando volta. Não é IP, nome nem e-mail.
  let v = '';
  if (escolha === 'sim') {
    try {
      v = localStorage.getItem('paranoia-visitante') || '';
      if (!v) { v = sorteio(); localStorage.setItem('paranoia-visitante', v); }
    } catch { v = ''; }
  }
  const utm = new URLSearchParams(location.search).get('utm_source') || '';
  const r = registrar.primeira || tipo === 'ping' || tipo === 'saiu' ? '' : document.referrer;
  if (tipo !== 'ping' && tipo !== 'saiu') registrar.primeira = true;
  navigator.sendBeacon(`${API}/api/visita`, JSON.stringify({ t: tipo, p: pagina, r, u: utm, v, s }));
  if (tipo === 'pagina') { registrar.pagina = pagina; registrar.desde = Date.now(); }
  manterPresenca();
}

// Enquanto a aba está aberta e visível, avisa a cada 20 s que a pessoa continua na página.
// É assim que o app mostra o tempo em cada página e quem está na loja agora.
// Para sozinho depois de 30 minutos parado na mesma página.
function manterPresenca() {
  if (manterPresenca.ligado) return;
  manterPresenca.ligado = true;
  setInterval(() => {
    if (document.visibilityState !== 'visible' || !registrar.pagina) return;
    if (Date.now() - registrar.desde > 30 * 60000) return;
    registrar('ping', registrar.pagina);
  }, 10000);
  // Saiu (tela bloqueada, outro app, aba fechada): avisa na hora. Voltou: avisa na hora também.
  const sair = () => { if (registrar.pagina) registrar('saiu', registrar.pagina); };
  document.addEventListener('visibilitychange', () => {
    if (!registrar.pagina) return;
    if (document.visibilityState === 'hidden') sair();
    else registrar('ping', registrar.pagina);
  });
  addEventListener('pagehide', sair);
}

// Escolha de brinde do cliente: '' (automático), 'nenhum' ou 'idProduto|idVariante'.
function lerBrinde() { try { return localStorage.getItem(CHAVE_BRINDE) || ''; } catch { return ''; } }
function escolherBrinde(valor) { estado.brinde = valor; try { localStorage.setItem(CHAVE_BRINDE, valor); } catch { /* sem armazenamento */ } }

function lerCarrinho() {
  try { return JSON.parse(localStorage.getItem(CHAVE_CARRINHO)) || []; } catch { return []; }
}
function salvarCarrinho() {
  localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(estado.carrinho));
  if (!estado.carrinho.length && estado.brinde) escolherBrinde('');
  const total = estado.carrinho.reduce((s, i) => s + i.qtd, 0);
  const contador = document.getElementById('contador');
  contador.textContent = total;
  contador.toggleAttribute('data-zero', total === 0);
}
function avisar(texto) {
  const el = document.getElementById('aviso');
  el.textContent = texto;
  el.classList.add('visivel');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.remove('visivel'), 2600);
}
function parametrosDaUrl() {
  // Mercado Pago e PayPal devolvem dados na URL, às vezes antes e às vezes depois do "#".
  const p = new URLSearchParams(location.search);
  const hashQuery = location.hash.split('?').slice(1).join('&');
  new URLSearchParams(hashQuery).forEach((v, k) => p.set(k, v));
  return p;
}

async function chamarApi(caminho, corpo) {
  const r = await fetch(`${API}${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro || 'Não foi possível falar com a loja. Tente de novo.');
  return dados;
}

async function calcularFrete(destino, itens) {
  if (MODO_DEMO) {
    const comProduto = itensComProduto(itens);
    if (destino.pais && destino.pais !== 'BR' && comProduto.some((i) => ehEuropa(i.produto))) return somarEnvioDoBrasil(estado.tabelaFrete, destino.pais, comProduto, freteEuropaTabela(estado.tabelaFrete, destino.pais, comProduto));
    if (destino.pais && destino.pais !== 'BR') return freteInternacionalTabela(estado.tabelaFrete, destino.pais, itens);
    const { totalProdutos } = calcularCarrinho(estado.regras, itensComProduto(itens), { brinde: estado.brinde });
    return comRetirada(aplicarFreteGratis(estado.regras, freteBrasilTabela(estado.tabelaFrete, destino.cep, itens), totalProdutos, 'BR'), destino.cep);
  }
  return (await chamarApi('/api/frete', { itens, destino, brinde: estado.brinde })).opcoes;
}

function itensComProduto(itens) {
  return itens
    .map((i) => { const produto = produtoPorId(i.id); return { ...i, produto, variante: acharVariante(produto, i.variante) }; })
    .filter((i) => i.produto && i.variante);
}

function prazoTexto(o) {
  if (o.retirada) return `Pronto para retirar até ${janelaDeEntrega(0, diasProducao()).replace(/^chega até /, '')}. A gente combina pelo WhatsApp.`;
  const janela = o.dias ? janelaDeEntrega(o.dias, diasProducao()) : janelaDoPrazo(o.prazo, diasProducao());
  return janela ? janela.replace(/^chega/, 'Chega') : String(o.prazo || '');
}

const PAISES_EUROPA = ['DE', 'DK', 'ES', 'FR', 'GB', 'PT'];
const ehEuropa = (p) => p?.colecao === 'europa';
const temEuropaNoCarrinho = () => estado.carrinho.some((i) => ehEuropa(produtoPorId(i.id)));

// "Camiseta • Reign in Hell" vira { tipo: 'Camiseta', nome: 'Reign in Hell' }.
function partesDoNome(p) {
  const [a, b] = (p.nome_completo || p.nome).split(/\s+[•-]\s+/);
  return b ? { tipo: a.trim(), nome: b.trim() } : { tipo: '', nome: a.trim() };
}

// À venda: variação ligada, produto não marcado como esgotado e, se o app controla a quantidade, com estoque.
function aVenda(p, v) {
  return !!v && !!v.disponivel && !p.esgotado && !p.em_breve && (v.estoque == null || v.estoque > 0);
}

// Selo do card e da página: Em breve > Esgotado > Promoção > Novidade > Brinde.
function seloPromocao(p) {
  const pct = percentualPromocao(p);
  return pct ? `-${pct}%` : 'Promoção';
}
// Preço antigo (riscado) da variação mais barata entre as possíveis, quando há promoção com desconto.
function precoAntigo(variantes, preco) {
  const v = variantes.find((x) => x.preco === preco && x.preco_original != null);
  return v ? v.preco_original : null;
}
const riscado = (valor, moeda = 'BRL') => (valor != null ? `<s class="preco-antigo">${dinheiro(valor, moeda)}</s> ` : '');

function precoEuro(p, variante, original = false) {
  const v = variante || p.variantes.find((x) => aVenda(p, x)) || p.variantes[0];
  return original ? v.precos_exterior_original?.EUR : v.precos_exterior?.EUR;
}

function blocoPreco(valor, grande, produto, antigo = null) {
  if (produto && ehEuropa(produto)) {
    const eur = riscado(precoEuro(produto, null, true), 'EUR') + dinheiro(precoEuro(produto), 'EUR');
    return grande
      ? `<p class="preco">${eur}</p><p class="parcelas">Preço em euro, com envio de dentro da Europa</p>`
      : `<p>${eur}</p><small>enviado da Europa</small>`;
  }
  const pix = pctPix() ? `<span class="preco-pix">${brl(precoPix(valor))} no Pix</span>` : '';
  return grande
    ? `<p class="preco">${riscado(antigo)}${brl(valor)}</p>${pix ? `<p class="preco-pix-grande">${brl(precoPix(valor))} <span>no Pix (${pctPix()}% off)</span></p>` : ''}<p class="parcelas">ou <b class="marca">${parcelas()}x de ${brl(valor / parcelas())}</b> sem juros, ou até ${estado.regras.parcelas_max || 12}x no cartão</p>`
    : `<p>${riscado(antigo)}${brl(valor)}</p><small>${pix || `ou <span class="marca">${parcelas()}x de ${brl(valor / parcelas())}</span>`}</small>`;
}

function itensDoCarrinho() {
  return estado.carrinho.map(({ id, variante, qtd }) => ({ id, variante, qtd }));
}

// ---------- páginas ----------

// Na primeira abertura, as fotos dos cards esperam a capa terminar de carregar (não disputam a internet com ela).
let paginaCarregada = document.readyState === 'complete';
window.addEventListener('load', () => {
  paginaCarregada = true;
  document.querySelectorAll('img[data-card-src]').forEach((img) => { img.loading = 'lazy'; img.src = img.dataset.cardSrc; img.removeAttribute('data-card-src'); });
}, { once: true });

function card(p) {
  const { nome } = partesDoNome(p);
  return `
    <div class="card-caixa" data-id="${esc(p.id)}">
    <a class="card" href="/p/${p.id}" data-categoria="${esc(p.categoria)}" data-colecao="${esc(p.colecao || '')}">
      <div class="card-foto"><img ${paginaCarregada ? 'src' : 'data-card-src'}="${esc(pequena(p.miniatura))}" alt="${esc(p.nome_completo || p.nome)}" loading="lazy" width="480" height="600">${p.imagens[1] ? `<img data-hover="${esc(pequena(p.imagens[1]))}" alt="">` : ''}
        ${p.em_breve ? '<span class="card-selo destaque">Em breve</span>' : ehEuropa(p) ? '<span class="card-selo">Europe Collection</span>' : !p.variantes.some((v) => aVenda(p, v)) ? '<span class="card-selo">Esgotado</span>' : p.promocao ? `<span class="card-selo destaque">${seloPromocao(p)}</span>` : p.novidade ? '<span class="card-selo destaque">Novidade</span>' : precosDoBrinde(p) ? '<span class="card-selo destaque">Brinde com camiseta</span>' : ''}</div>
      <h3>${esc(ehEuropa(p) ? (p.nome_completo || nome).replace(' - ', ': ') : nome)}</h3>
      <div class="card-preco">${precoDoCard(p, p.variantes)}</div>
    </a>
    ${escolhaRapida(p)}
    </div>`;
}

// Preço do card: se as variantes possíveis têm preços diferentes, mostra "a partir de" o menor;
// quando a escolha no card deixa um preço só (ex.: Oversized), mostra esse preço.
function precoDoCard(p, variantes) {
  const precos = [...new Set(variantes.map((v) => v.preco))].sort((a, b) => a - b);
  const preco = precos[0] ?? p.preco;
  return `${precos.length > 1 && !ehEuropa(p) ? '<small class="a-partir">a partir de</small>' : ''}${blocoPreco(preco, false, p, precoAntigo(variantes, preco))}`;
}

// Adicionar ao carrinho direto da vitrine: no computador aparece ao passar o mouse na foto,
// no celular pelo botão + no canto da foto.
function escolhaRapida(p) {
  if (!p.variantes.some((v) => aVenda(p, v))) return '';
  const linhas = p.opcoes.map((o, i) => (o.valores.length < 2 ? '' : `
      <div class="rapido-linha" role="group" aria-label="${esc(o.nome)}">${o.valores.map((val) => `<button type="button" data-op="${i}" data-valor="${esc(val)}" data-som="tecla" aria-pressed="false">${esc(bonito(val))}</button>`).join('')}</div>`)).join('');
  return `
    <div class="card-rapido">
      <button type="button" class="rapido-abrir" aria-label="Adicionar ${esc(partesDoNome(p).nome)} ao carrinho" aria-expanded="false">+</button>
      <div class="rapido-painel">${linhas}
        <p class="rapido-erro" role="alert" hidden></p>
        <button type="button" class="rapido-adicionar">Adicionar ao carrinho</button>
      </div>
    </div>`;
}

function ligarEscolhaRapida(raiz) {
  raiz.querySelectorAll('.card-caixa:not([data-ligado])').forEach((caixa) => {
    caixa.dataset.ligado = '1';
    const p = produtoPorId(caixa.dataset.id);
    const painel = caixa.querySelector('.card-rapido');
    if (!p || !painel) return;
    const escolha = p.opcoes.map((o) => (o.valores.length === 1 ? o.valores[0] : ''));
    const erro = painel.querySelector('.rapido-erro');
    const $preco = caixa.querySelector('.card-preco');
    const atualizar = () => {
      painel.querySelectorAll('[data-op]').forEach((b) => {
        const i = Number(b.dataset.op);
        b.setAttribute('aria-pressed', String(escolha[i] === b.dataset.valor));
        const outra = [...escolha]; outra[i] = b.dataset.valor;
        b.disabled = !p.variantes.some((v) => aVenda(p, v) && v.valores.every((val, j) => !outra[j] || val === outra[j]));
      });
      // O preço do card acompanha a escolha (Básica x Oversized).
      const possiveis = p.variantes.filter((v) => v.valores.every((val, j) => !escolha[j] || val === escolha[j]));
      if ($preco && possiveis.length) $preco.innerHTML = precoDoCard(p, possiveis);
    };
    atualizar();
    painel.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      ev.preventDefault();
      if (b.classList.contains('rapido-abrir')) {
        const aberto = painel.classList.toggle('aberto');
        b.setAttribute('aria-expanded', String(aberto));
        b.textContent = aberto ? '×' : '+';
        return;
      }
      if (b.dataset.op) { escolha[Number(b.dataset.op)] = escolha[Number(b.dataset.op)] === b.dataset.valor ? '' : b.dataset.valor; erro.hidden = true; return atualizar(); }
      const falta = p.opcoes.find((o, i) => !escolha[i]);
      if (falta) { erro.textContent = `Escolha ${falta.nome.toLowerCase()}.`; erro.hidden = false; return; }
      const v = p.opcoes.length ? p.variantes.find((x) => x.valores.every((val, i) => val === escolha[i])) : p.variantes[0];
      if (!v || !aVenda(p, v)) { erro.textContent = 'Essa combinação esgotou.'; erro.hidden = false; return; }
      if (conflitoDeLoja(p)) { erro.textContent = conflitoDeLoja(p); erro.hidden = false; return; }
      // 170 g ou 240 g: a escolha fica na página da peça.
      if (temGramatura(p, escolha)) { location.hash = `#/p/${p.id}`; avisar('Escolha a gramatura: 170 g ou 240 g.'); return; }
      adicionarItem(p, v);
      b.textContent = 'Adicionado';
      setTimeout(() => { b.textContent = 'Adicionar ao carrinho'; }, 1600);
    });
  });
}

// A loja do Brasil (só BRL, só Brasil) e a Europe Collection (só EUR, só Europa) não se misturam no carrinho.
function conflitoDeLoja(p) {
  const outra = estado.carrinho.some((i) => { const x = produtoPorId(i.id); return x && ehEuropa(x) !== ehEuropa(p); });
  if (!outra) return '';
  return ehEuropa(p)
    ? 'Seu carrinho tem peças da loja do Brasil. A Europe Collection é vendida separadamente: finalize ou esvazie o carrinho antes.'
    : 'Seu carrinho tem peças da Europe Collection, que é vendida separadamente. Finalize ou esvazie o carrinho antes.';
}

function adicionarItem(p, v) {
  const existente = estado.carrinho.find((i) => i.id === p.id && i.variante === v.id);
  if (existente) existente.qtd = Math.min(10, existente.qtd + 1);
  else estado.carrinho.push({ id: p.id, variante: v.id, qtd: 1 });
  salvarCarrinho();
  window.Sons?.toca('aviso');
  registrar('carrinho', `/p/${p.id}`);
  avisar(`${partesDoNome(p).nome}${v.valores.length ? ` (${bonito(v.valores.join(', '))})` : ''} está no carrinho.`);
  const contador = document.getElementById('contador');
  contador.classList.remove('pulo'); void contador.offsetWidth; contador.classList.add('pulo');
}

// Vitrine por estilo, com páginas numeradas (sem rolagem infinita).
const POR_PAGINA = 12;
const ESTILOS = [['camiseta', 'Camisetas'], ['oversized', 'Oversized'], ['moletom', 'Moletons'], ['manga-longa', 'Manga longa'], ['acessorio', 'Acessórios']];
const produtosDoEstilo = (cat) => estado.produtos.filter((p) => !ehEuropa(p) && (cat === 'oversized' ? temOversized(p) : p.categoria === cat));

function paginacao(total, atual, link) {
  const paginas = Math.ceil(total / POR_PAGINA);
  if (paginas < 2) return '';
  const itens = Array.from({ length: paginas }, (_, i) => i + 1).map((n) => (n === atual
    ? `<span aria-current="page">${n}</span>`
    : `<a href="${link(n)}" data-pagina="${n}" aria-label="Página ${n}">${n}</a>`)).join('');
  return `<nav class="paginacao" aria-label="Páginas">
    ${atual > 1 ? `<a href="${link(atual - 1)}" data-pagina="${atual - 1}" aria-label="Página anterior">‹</a>` : ''}${itens}${atual < paginas ? `<a href="${link(atual + 1)}" data-pagina="${atual + 1}" aria-label="Próxima página">›</a>` : ''}</nav>`;
}

// Categorias de acessório criadas no app (cinzeiros, bolsas...), só as que têm peça.
function categoriasAcessorio() {
  const lista = estado.regras.categorias_acessorio || estado.categoriasAcessorios || [];
  const acessorios = produtosDoEstilo('acessorio');
  return lista.filter((c) => acessorios.some((p) => p.subcategoria === c.id));
}

function abasAcessorio(atual) {
  const cats = categoriasAcessorio();
  if (cats.length < 2) return '';
  return `<nav class="filtros sub" aria-label="Tipos de acessório"><a href="#/c/acessorio" ${!atual ? 'aria-current="page"' : ''}>Todos</a>${cats.map((c) => `<a href="#/c/acessorio?sub=${encodeURIComponent(c.id)}" ${c.id === atual ? 'aria-current="page"' : ''}>${esc(c.nome)}</a>`).join('')}</nav>`;
}

function gradeDaPagina(cat, pagina, sub = '') {
  const lista = produtosDoEstilo(cat).filter((p) => !sub || p.subcategoria === sub);
  const total = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(Math.max(1, pagina), total);
  return { lista, atual, itens: lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA) };
}

function paginaEstilo(cat) {
  const nomeEstilo = ESTILOS.find(([c]) => c === cat)?.[1];
  if (!nomeEstilo || !produtosDoEstilo(cat).length) return paginaNaoEncontrada();
  const sub = cat === 'acessorio' ? categoriasAcessorio().find((c) => c.id === parametrosDaUrl().get('sub')) : null;
  const { lista, atual, itens } = gradeDaPagina(cat, Number(parametrosDaUrl().get('pagina')) || 1, sub?.id);
  if (sub || !['camiseta', 'oversized'].includes(cat)) document.title = `${sub ? sub.nome : nomeEstilo} | PARANOIA`;
  $conteudo.innerHTML = `
    <section class="secao pagina-estilo">
      <div class="secao-titulo"><h1>${esc(nomeEstilo)}</h1><span>${lista.length} ${lista.length === 1 ? 'peça' : 'peças'}</span></div>
      ${abasEstilo(cat, (c) => `/c/${c}`)}
      ${cat === 'acessorio' ? abasAcessorio(sub?.id) : ''}
      <div class="grade paginada">${itens.map(card).join('')}</div>
      ${paginacao(lista.length, atual, (n) => `#/c/${cat}${sub || n > 1 ? '?' : ''}${sub ? `sub=${encodeURIComponent(sub.id)}` : ''}${sub && n > 1 ? '&' : ''}${n > 1 ? `pagina=${n}` : ''}`)}
    </section>`;
  ligarEscolhaRapida($conteudo);
}

function abasEstilo(atual, link, soRoupas = false) {
  const abas = ESTILOS.filter(([c]) => (!soRoupas || c !== 'acessorio') && produtosDoEstilo(c).length);
  return `<nav class="filtros" aria-label="Estilos">${abas.map(([c, n]) => `<a href="${link(c)}" data-estilo="${c}" ${c === atual ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
}

// Seções da página inicial, na ordem e com os textos escolhidos no app (Layout, igual ao editor da Nuvemshop).
// Sem nada salvo no app, vale a ordem e os textos padrão abaixo.
const SECOES_PADRAO = ['capa', 'embreve', 'letreiro', 'ofertas', 'roupas', 'acessorios', 'modelos', 'drop', 'instagram'];
const TEXTOS_PADRAO = {
  roupas: { titulo: 'Roupas' },
  acessorios: { titulo: 'Acessórios' },
  modelos: { titulo: 'Básica ou oversized' },
  drop: { titulo: 'Próximo drop', texto: 'Estampa nova sai em tiragem curta e esgota rápido. Entre na lista e receba o aviso no WhatsApp antes de abrir para todo mundo.', botao: 'Me avise no WhatsApp' },
  instagram: { titulo: 'No Instagram' },
  embreve: { titulo: 'Novo drop', texto: 'Estampa nova chegando. Fique de olho.', data: '2026-12-26T00:00', depois: 'Chegou' },
};
function secoesDaHome() {
  const salvas = Array.isArray(estado.layout?.secoes) ? estado.layout.secoes.filter((s) => SECOES_PADRAO.includes(s?.id)) : [];
  const ids = salvas.map((s) => s.id);
  // "Em breve" só aparece quando ligado no app.
  const todas = [...salvas, ...SECOES_PADRAO.filter((id) => !ids.includes(id)).map((id) => ({ id, ativo: id !== 'embreve' }))];
  return todas.map((s) => ({ ...TEXTOS_PADRAO[s.id], ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== '' && v != null)) }));
}

function paginaInicial() {
  const doBrasil = estado.produtos.filter((p) => !ehEuropa(p));
  const roupas = doBrasil.filter((p) => p.categoria !== 'acessorio');
  const acessorios = doBrasil.filter((p) => p.categoria === 'acessorio');
  // Letreiro: uma vez cada estampa das roupas BR, menos as desligadas no app.
  // Mais as frases que ele escreveu no app; a chave semNomes tira todas as estampas de uma vez.
  const confLetreiro = secoesDaHome().find((x) => x.id === 'letreiro') || {};
  const foraDoLetreiro = new Set(confLetreiro.desligadas || []);
  const estampas = confLetreiro.semNomes ? [] : [...new Set(roupas.filter((p) => !p.oculto).map((p) => partesDoNome(p).nome))].filter((n) => !foraDoLetreiro.has(n));
  // O ✶ entre os itens já é automático: tira o das pontas das frases.
  const nomes = [...estampas, ...(confLetreiro.extrasAtivas ? confLetreiro.extras || [] : []).map((f) => f.replace(/^[\s✶*]+|[\s✶*]+$/g, '')).filter(Boolean)].map((n) => `<span>${esc(n)}</span>`).join('');
  const tres = estado.regras.desconto_quantidade?.find((f) => f.minimo === 3)?.percentual ?? 11;
  const blocos = {
    capa: () => heroHtml(),
    embreve: (s) => `<section class="secao embreve" data-secao="embreve" data-ate="${esc(s.data)}" data-depois="${esc(s.depois)}">
      <span class="embreve-selo">Em breve</span>
      <h2>${esc(s.titulo)}</h2>
      ${s.texto ? `<p>${esc(s.texto)}</p>` : ''}
      <div class="contagem" role="timer" aria-live="off">
        ${['dias', 'horas', 'min', 'seg'].map((u) => `<div><b data-u="${u}">00</b><small>${u}</small></div>`).join('')}
      </div>
      <p class="embreve-data">${esc(dataDoEmBreve(s.data))}</p>
    </section>`,
    letreiro: () => (!nomes ? '' : `<div class="letreiro" aria-hidden="true" data-secao="letreiro" data-velocidade="${confLetreiro.velocidade || 4}"><div>${nomes}</div></div>`),
    ofertas: () => `<div class="faixa-ofertas" data-secao="ofertas">
      <span>Frete grátis acima de ${brl(estado.regras.frete_gratis_acima)}</span>
      <span>Leve 3 camisetas: ${tres}% off</span>
      ${pctPix() ? `<span>${pctPix()}% off no Pix</span>` : ''}
    </div>`,
    roupas: (s) => `<section class="secao" id="colecao" data-secao="roupas">
      <div class="secao-titulo"><h2>${esc(s.titulo)}</h2><span>${roupas.length} peças</span></div>
      <div id="vitrine-roupas"></div>
    </section>`,
    acessorios: (s) => (acessorios.length ? `
    <section class="secao acessorios" id="acessorios" data-secao="acessorios">
      <div class="secao-titulo"><h2>${esc(s.titulo)}</h2><span>${acessorios.length} peças</span></div>
      ${abasAcessorio('')}
      <div class="grade paginada">${acessorios.slice(0, POR_PAGINA).map(card).join('')}</div>
      ${acessorios.length > POR_PAGINA ? '<a class="nota" href="#/c/acessorio">Ver todos os acessórios</a>' : ''}
    </section>` : ''),
    modelos: (s) => `<section class="secao modelos" data-secao="modelos">
      <div class="secao-titulo"><h2>${esc(s.titulo)}</h2></div>
      <div class="modelos-grade">
        <div><h3>Oversized</h3><p class="modelos-malha">Malha ${esc(estado.produtos.some((x) => x.gramaturas && !x.oculto) ? '170 g ou 240 g' : estado.malha.Oversized || '').replace(/ g/g, ' g')}</p><p>Mais encorpada, corte largo, gola canelada de 2,7 cm.</p></div>
        <div><h3>Básica</h3><p class="modelos-malha">Malha ${esc(estado.malha['Básica'] || '').replace(' ', ' ')}</p><p>Mais leve, corte tradicional.</p></div>
        <ul class="qualidade">${estado.qualidade.map(([t, d]) => `<li><strong>${esc(t)}</strong>${esc(d)}</li>`).join('')}</ul>
      </div>
    </section>`,
    drop: (s) => `<section class="secao drop" data-secao="drop">
      <div>
        <h2>${esc(s.titulo)}</h2>
        <p>${esc(s.texto)}</p>
      </div>
      <a class="botao curto" href="${linkZap('Quero entrar na lista do próximo drop da PARANOIA.')}" target="_blank" rel="noopener">${esc(s.botao)}</a>
    </section>`,
    instagram: (s) => `<section class="secao insta" id="insta" aria-labelledby="insta-titulo" data-secao="instagram">
      <div class="secao-titulo"><h2 id="insta-titulo">${esc(s.titulo)}</h2><a class="nota" href="${INSTAGRAM}" target="_blank" rel="noopener">Seguir @sua.paranoia</a></div>
      <div class="insta-grade" id="insta-grade"></div>
    </section>`,
  };
  // Prévia de teste: vitrine animada + boxes de todas as peças (Brasil com filtro, depois Europe Collection).
  // Seções antigas de roupas/acessórios saem (repetiam a vitrine); letreiro e ofertas ficam, no estilo novo.
  const ativas = secoesDaHome().filter((s) => s.ativo !== false);
  const sec = (id) => ativas.find((x) => x.id === id);
  const europa = estado.produtos.filter((p) => ehEuropa(p));
  const filtrosBr = [['tudo', 'Tudo'], ...ESTILOS.filter(([c]) => produtosDoEstilo(c).length)];
  $conteudo.innerHTML = [
    heroHtml(),
    sec('embreve') ? blocos.embreve(sec('embreve')) : '',
    sec('letreiro') ? blocos.letreiro() : '',
    sec('ofertas') ? blocos.ofertas() : '',
    `<section class="vitrine3" id="colecao">
      <div class="vitrine3-cab"><h2>Peças do Brasil</h2><div class="vitrine3-filtros" role="tablist">${filtrosBr.map(([c, n], i) => `<button type="button" role="tab" data-filtro="${c}" aria-selected="${i === 0}">${esc(n)}</button>`).join('')}</div></div>
      <div class="grade vitrine3-grade" id="grade-br">${doBrasil.map(card).join('')}</div>
    </section>`,
    europa.length ? `<section class="vitrine3 vitrine3-europa" id="europa">
      <div class="vitrine3-cab"><div><h2>Europe Collection</h2><p>Feitas e enviadas de dentro da Europa (Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido), com preço em euro e sem taxa de importação.</p></div></div>
      <div class="grade vitrine3-grade">${europa.map(card).join('')}</div>
    </section>` : '',
    sec('modelos') ? blocos.modelos(sec('modelos')) : '',
    sec('drop') ? blocos.drop(sec('drop')) : '',
    sec('instagram') ? blocos.instagram(sec('instagram')) : '',
  ].join('\n');
  const gradeBr = document.getElementById('grade-br');
  $conteudo.querySelector('.vitrine3-filtros').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (!b) return;
    const lista = b.dataset.filtro === 'tudo' ? doBrasil : produtosDoEstilo(b.dataset.filtro);
    $conteudo.querySelectorAll('.vitrine3-filtros button').forEach((x) => x.setAttribute('aria-selected', x === b));
    gradeBr.innerHTML = lista.map(card).join('');
    ligarEscolhaRapida(gradeBr);
    revelarBoxes(gradeBr);
  });
  revelarBoxes($conteudo);

  // Roupas: uma aba por estilo (começa em Camisetas) e páginas numeradas, trocando no lugar.
  const vitrine = document.getElementById('vitrine-roupas');
  const mostrar = (cat, pagina, rolar) => {
    const { lista, atual, itens } = gradeDaPagina(cat, pagina);
    try { sessionStorage.setItem('paranoia-vitrine', JSON.stringify({ cat, pagina: atual })); } catch { /* sem sessionStorage */ }
    vitrine.innerHTML = `${abasEstilo(cat, (c) => `/c/${c}`, true)}
      <div class="grade paginada">${itens.map(card).join('')}</div>
      ${paginacao(lista.length, atual, (n) => `#/c/${cat}${n > 1 ? `?pagina=${n}` : ''}`)}`;
    ligarEscolhaRapida(vitrine);
    if (rolar) document.getElementById('colecao').scrollIntoView({ behavior: 'smooth' });
    vitrine.onclick = (ev) => {
      const aba = ev.target.closest('.filtros [data-estilo]');
      const pag = ev.target.closest('.paginacao [data-pagina]'); // o body também tem data-pagina
      if (aba) { ev.preventDefault(); mostrar(aba.dataset.estilo, 1, false); }
      else if (pag) { ev.preventDefault(); mostrar(cat, Number(pag.dataset.pagina), true); }
    };
  };
  // Volta no estilo e na página em que a pessoa estava (ex.: saiu da página 2 para ver uma peça).
  let salva = null;
  try { salva = JSON.parse(sessionStorage.getItem('paranoia-vitrine') || 'null'); } catch { /* sem sessionStorage */ }
  const padrao = roupas.some((p) => p.categoria === 'camiseta') ? 'camiseta' : roupas[0]?.categoria;
  const valida = salva && roupas.some((p) => p.categoria === salva.cat);
  if (vitrine) mostrar(valida ? salva.cat : padrao, valida ? Number(salva.pagina) || 1 : 1, false);
  ligarEscolhaRapida($conteudo.querySelector('#acessorios') || document.createElement('div'));
  iniciarHero({ produtoPorId, brl, parcelas: parcelas() });
  ligarCapa();
  ligarContagem();
  ligarLetreiro();
  carregarInstagram();
}

// Boxes sobem suavemente ao entrar na tela (prévia de teste).
function revelarBoxes(raiz) {
  const caixas = [...raiz.querySelectorAll('.card-caixa')].filter((c) => !c.classList.contains('revelar'));
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
  caixas.forEach((c) => { c.classList.add('revelar'); io.observe(c); });
}

// Letreiro: repete os itens até cobrir a tela (sem buraco na emenda) e anda na velocidade do app
// (1 a 10; cada ponto = 10 px por segundo; padrão 4).
function ligarLetreiro() {
  const faixa = $conteudo.querySelector('.letreiro');
  const trilho = faixa?.firstElementChild;
  if (!trilho) return;
  const base = trilho.innerHTML;
  const largura = Math.max(window.innerWidth, 1920);
  for (let i = 0; trilho.scrollWidth < largura && i < 60; i++) trilho.insertAdjacentHTML('beforeend', base);
  trilho.insertAdjacentHTML('beforeend', trilho.innerHTML); // duas metades iguais: anda -50% e emenda certinho
  const pxPorSegundo = 10 * (Number(faixa.dataset.velocidade) || 4);
  trilho.style.animationDuration = `${Math.max(4, trilho.scrollWidth / 2 / pxPorSegundo)}s`;
}

// Contagem regressiva do "Em breve". A data vem do app no horário de Brasília.
function momentoDoEmBreve(data) { return new Date(`${data}:00-03:00`).getTime(); }
function dataDoEmBreve(data) {
  const t = momentoDoEmBreve(data);
  if (Number.isNaN(t)) return '';
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long' }).format(t);
  const hora = data.slice(11, 16);
  return hora === '00:00' ? `Chega dia ${dia}` : `Chega dia ${dia}, às ${hora.replace(':00', 'h').replace(':', 'h')}`;
}
let relogioEmBreve;
function ligarContagem() {
  clearInterval(relogioEmBreve);
  const secao = $conteudo.querySelector('.embreve');
  if (!secao) return;
  const fim = momentoDoEmBreve(secao.dataset.ate);
  const campos = Object.fromEntries([...secao.querySelectorAll('[data-u]')].map((b) => [b.dataset.u, b]));
  const passo = () => {
    if (!secao.isConnected) { clearInterval(relogioEmBreve); return; }
    const falta = Math.max(0, Math.floor((fim - Date.now()) / 1000)) || 0;
    const v = { dias: Math.floor(falta / 86400), horas: Math.floor(falta / 3600) % 24, min: Math.floor(falta / 60) % 60, seg: falta % 60 };
    for (const [u, b] of Object.entries(campos)) b.textContent = String(v[u]).padStart(2, '0');
    // Acabou: mostra o texto escolhido no app. 1 dia depois, a seção some sozinha (menos na prévia do app).
    if (!falta) {
      if (Date.now() - fim > 86400000 && !PREVIA) { secao.remove(); clearInterval(relogioEmBreve); return; }
      secao.classList.add('chegou');
      secao.querySelector('.embreve-selo').textContent = secao.dataset.depois || 'Chegou';
      secao.querySelector('.embreve-data').textContent = '';
      clearInterval(relogioEmBreve);
    }
  };
  passo();
  relogioEmBreve = setInterval(passo, 1000);
}

// Feed do @sua.paranoia: só busca quando a pessoa chega perto da seção, para não pesar a abertura.
const INSTAGRAM = 'https://www.instagram.com/sua.paranoia/';
function carregarInstagram() {
  const secao = document.getElementById('insta');
  if (!secao) return;
  const desenhar = (posts, previa) => {
    const grade = document.getElementById('insta-grade');
    if (!grade) return;
    if (!posts.length) { secao.classList.add('so-link'); return; }
    grade.innerHTML = posts.map((post) => `
      <a href="${esc(post.link)}" target="_blank" rel="noopener" class="insta-post${post.video ? ' video' : ''}" aria-label="${esc(post.legenda || 'Post no Instagram')}">
        <img src="${esc(post.imagem)}" alt="" loading="lazy" decoding="async" width="320" height="320"></a>`).join('')
      + (previa ? '<p class="nota insta-previa">Prévia: na loja no ar, aqui aparecem os 6 posts mais recentes do @sua.paranoia.</p>' : '');
  };
  const buscar = async () => {
    if (MODO_DEMO) {
      const fotos = ['nma', 'evil-walks-beside-me', 'reign-in-hell', 'fears-grow-old', 'cold-alone-alive', 'blinding-faith'];
      return desenhar(fotos.map((n) => ({ imagem: `img/capa/${n}-480.webp`, link: INSTAGRAM, legenda: '' })), true);
    }
    try {
      const r = await fetch(`${API}/api/instagram`);
      desenhar(r.ok ? (await r.json()).posts || [] : [], false);
    } catch { desenhar([], false); }
  };
  if (!('IntersectionObserver' in window)) return buscar();
  const obs = new IntersectionObserver((entradas) => {
    if (!entradas.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    buscar();
  }, { rootMargin: '400px' });
  obs.observe(secao);
}

// Capa da home. Sem layout salvo no app: uma foto só, em preto e branco (já gravada assim no arquivo), em tela cheia
// (escolha do Guilherme), para abrir rápido no 4G: celular baixa a versão em pé (77 a 148 KB), computador a deitada (125 KB).
// Com layout salvo no app (catalogo.layout): banners com foto de celular e de computador, texto e cores dele.
// Mais de um banner: troca sozinho a cada X segundos com um fade (sem fade se a pessoa pediu menos movimento).
const CAPA_PADRAO = {
  celular: 'img/capa/capa-celular.webp',
  celular480: 'img/capa/capa-celular-480.webp',
  computador: 'img/capa/capa-computador.webp',
  alt: 'Camiseta Negative Mental Attitude, estampa do lobo em pele de cordeiro',
};

function capaDaHome() {
  const layout = estado.layout || {};
  const banners = layout.banners?.length ? layout.banners : [{ ...CAPA_PADRAO, padrao: true }];
  // Amarelo antigo (#e8c547) = seguir a cor de destaque: trocar o destaque no app muda tudo que era amarelo.
  const cor = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') && v.toLowerCase() !== '#e8c547' ? v : '');
  const estilo = [cor(layout.corTitulo) && `--capa-titulo:${layout.corTitulo}`, cor(layout.corTexto) && `--capa-texto:${layout.corTexto}`].filter(Boolean).join(';');
  const texto = layout.texto || `${estado.regras.slogan || ''}. Estampas autorais, feitas em Minas.`;
  const foto = (b, i) => {
    const img = b.padrao
      ? `<img src="${b.celular}" srcset="${b.celular480} 480w, ${b.celular} 720w" sizes="100vw" alt="${esc(b.alt)}" width="720" height="1000" fetchpriority="high" decoding="async">`
      : `<img src="${esc(b.celular)}" alt="${esc(b.alt || 'PARANOIA')}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
    // GIF funciona como foto. Vídeo (MP4): escolhe o arquivo do celular ou do computador na hora de montar a capa.
    const ehVideo = (u) => /\.(mp4|webm)([?#]|$)/i.test(u || '');
    const noPc = matchMedia('(min-width: 861px)').matches;
    const escolhido = noPc ? (b.computador || b.celular) : (b.celular || b.computador);
    const video = ehVideo(b.celular) || ehVideo(b.computador);
    const picture = !video
      ? `<picture><source media="(min-width: 861px)" srcset="${esc(b.computador)}">${img}</picture>`
      : ehVideo(escolhido)
        ? `<video class="capa-video" src="${esc(escolhido)}" muted autoplay loop playsinline ${i === 0 ? 'preload="auto"' : 'preload="metadata"'} aria-label="${esc(b.alt || 'PARANOIA')}"></video>`
        : `<img src="${esc(escolhido)}" alt="${esc(b.alt || 'PARANOIA')}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
    // b.ajuste (escolhido no app por banner): 'preencher' (padrão, cobre a largura toda) ou 'inteira' (arte inteira, laterais desfocadas no monitor largo).
    // b.pb (chave de cada banner no app): true = preto e branco, false = colorido; sem valor, vale a chave geral.
    const classe = `capa-slide${i === 0 ? ' ativo' : ''}${b.ajuste === 'inteira' ? ' capa-inteira' : ''}${b.pb === true ? ' slide-pb' : b.pb === false ? ' slide-cor' : ''}`;
    // --fundo: a mesma foto, desfocada, preenche as laterais em monitor largo (a foto aparece inteira, sem esticar).
    const fundo = ehVideo(escolhido) ? '' : ` style="--fundo:url('${esc(new URL(b.computador || b.celular, document.baseURI).href)}')"`; // endereço completo: url() em variável CSS resolve a partir da pasta css/
    const textos = ` data-titulo="${esc(b.titulo || layout.titulo || 'Bad Vibes')}" data-texto="${esc(b.texto || texto)}"`; // texto de cada banner, trocado junto com a foto
    return b.link ? `<a class="${classe}"${fundo}${textos} href="${esc(linkDoApp(b.link))}"${abreFora(b.link)} aria-label="${esc(b.alt || 'Ver mais')}">${picture}</a>` : `<div class="${classe}"${fundo}${textos}>${picture}</div>`;
  };
  const varios = banners.length > 1;
  return `
    <section data-secao="capa" class="capa capa-cor${layout.pretoEBranco === false ? '' : ' capa-pb'}${varios ? ' capa-varios' : ''}"${estilo ? ` style="${estilo}"` : ''} data-segundos="${Number(layout.segundos) || 6}">
      ${banners.map(foto).join('')}
      <div class="capa-cor-texto">
  ${varios ? `<div class="capa-pontos" role="tablist" aria-label="Banners">${banners.map((_, i) => `<button type="button" role="tab" aria-label="Banner ${i + 1}" aria-selected="${i === 0}" data-banner="${i}"></button>`).join('')}</div>` : ''}
        <h1>${esc(banners[0].titulo || layout.titulo || 'Bad Vibes')}</h1>
        <p>${esc(banners[0].texto || texto)}</p>
        <nav class="capa-cor-atalhos" aria-label="Atalhos">
          <a href="/c/camiseta">Camisetas</a><a href="/c/moletom">Moletons</a><a href="/c/acessorio">Acessórios</a>
        </nav>
      </div>
    </section>`;
}

// Troca dos banners: só roda com a home aberta e a aba visível; o toque num ponto escolhe o banner.
let relogioCapa = null;
function ligarCapa() {
  clearInterval(relogioCapa);
  const capa = document.querySelector('.capa-varios');
  if (!capa) return;
  const slides = [...capa.querySelectorAll('.capa-slide')];
  const pontos = [...capa.querySelectorAll('[data-banner]')];
  let atual = 0;
  const mostrar = (i) => {
    atual = (i + slides.length) % slides.length;
    slides.forEach((s, j) => s.classList.toggle('ativo', j === atual));
    const h1 = capa.querySelector('.capa-cor-texto h1');
    const p = capa.querySelector('.capa-cor-texto > p');
    if (h1 && h1.textContent !== slides[atual].dataset.titulo) h1.textContent = slides[atual].dataset.titulo;
    if (p && p.textContent !== slides[atual].dataset.texto) p.textContent = slides[atual].dataset.texto;
    pontos.forEach((p, j) => p.setAttribute('aria-selected', String(j === atual)));
    // a próxima foto já começa a baixar antes de aparecer
    slides[(atual + 1) % slides.length].querySelector('img')?.removeAttribute('loading');
    slides[atual].querySelector('video')?.play?.().catch(() => {});
  };
  const segundos = Math.min(20, Math.max(3, Number(capa.dataset.segundos) || 6));
  const iniciar = () => {
    clearInterval(relogioCapa);
    relogioCapa = setInterval(() => {
      if (!document.body.contains(capa)) { clearInterval(relogioCapa); return; }
      if (!document.hidden) mostrar(atual + 1);
    }, segundos * 1000);
  };
  pontos.forEach((p) => p.addEventListener('click', () => { mostrar(Number(p.dataset.banner)); iniciar(); }));
  // arrastar para o lado no celular
  let inicioX = null;
  capa.addEventListener('touchstart', (e) => { inicioX = e.touches[0].clientX; }, { passive: true });
  capa.addEventListener('touchend', (e) => {
    if (inicioX === null) return;
    const dx = e.changedTouches[0].clientX - inicioX;
    inicioX = null;
    if (Math.abs(dx) > 50) { mostrar(atual + (dx < 0 ? 1 : -1)); iniciar(); }
  });
  iniciar();
}

// Segunda foto do card: só baixa quando o mouse passa por cima (no celular nunca, porque não há hover).
if (matchMedia('(hover: hover)').matches) {
  document.addEventListener('pointerover', (ev) => {
    const img = ev.target.closest?.('.card')?.querySelector('img[data-hover]');
    if (img) { img.src = img.dataset.hover; img.removeAttribute('data-hover'); }
  });
}


// A Europe Collection é uma página oculta: não aparece no menu nem na vitrine, só abre pelo link /eu-collection.
function marcarOculta(oculta) {
  let meta = document.querySelector('meta[name=robots]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'robots'; document.head.append(meta); }
  meta.content = oculta ? 'noindex, nofollow' : 'index, follow';
}

// Página própria da Europe Collection, separada da loja do Brasil.
function paginaEuropa() {
  document.title = 'Europe Collection | PARANOIA';
  marcarOculta(true);
  const daEuropa = estado.produtos.filter(ehEuropa);
  $conteudo.innerHTML = `
    <section class="secao europa-pagina">
      <div class="secao-titulo"><h1>Europe Collection</h1><span>${daEuropa.length} peças</span></div>
      <p class="europa-intro">Feita sob encomenda e enviada de dentro da Europa para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido. Preço em euro, sem taxa de importação. Pagamento com cartão ou PayPal.</p>
      <div class="grade">${daEuropa.map(card).join('')}</div>
    </section>`;
}

// Boxes de destaque (até 4) e ficha técnica. Na camiseta, a malha e a gola mudam com o modelo:
// a Oversized tem gola canelada de 2,7 cm; a Básica não mostra gola.
function desenharDestaques(p, modelo) {
  if (!modelo && /oversized/i.test(p.nome_completo || p.nome)) modelo = 'Oversized';
  const camiseta = p.categoria === 'camiseta' && !ehEuropa(p);
  const roupa = ['camiseta', 'manga-longa', 'moletom'].includes(p.categoria);
  const doModelo = camiseta && estado.malha[modelo]
    ? [[`Malha ${estado.malha[modelo]}`, modelo === 'Oversized' ? 'encorpada, corte largo' : 'mais leve, corte tradicional'], ...(estado.qualidadePorModelo[modelo] || [])]
    : [];
  // O que ele preenche no app aparece exatamente assim: primeiro os destaques do modelo escolhido,
  // depois os do produto. Só sem nenhum dos dois o site monta a lista padrão.
  const porModelo = p.destaques_por_modelo?.[modelo];
  const editados = porModelo?.some((d) => d?.[0]) ? porModelo : p.destaques?.some((d) => d?.[0]) ? p.destaques : null;
  const boxes = (editados || [...doModelo, ...(roupa && !ehEuropa(p) ? estado.qualidade : [])]).filter((d) => d?.[0]).slice(0, 4);
  const $d = document.getElementById('destaques');
  if ($d) {
    $d.hidden = !boxes.length;
    $d.innerHTML = boxes.map(([t, d]) => `<li><strong>${esc(textoComGramaturas(p, t))}</strong>${esc(textoComGramaturas(p, d || ''))}</li>`).join('');
  }
  const ficha = [...(p.ficha_tecnica || []), ...(camiseta ? estado.fichaPorModelo[modelo] || [] : [])];
  const $f = document.getElementById('ficha');
  if ($f) {
    $f.hidden = !ficha.length;
    document.getElementById('ficha-lista').innerHTML = ficha.map((t) => `<li>${esc(textoComGramaturas(p, t))}</li>`).join('');
  }
}

// Aviso de brinde na página do produto.
function textoBrinde(p) {
  const b = precosDoBrinde(p);
  if (!b || ehEuropa(p)) return '';
  const valor = (v) => (v > 0 ? `por ${brl(v)}` : 'grátis');
  return `<p class="brinde-aviso"><strong>Brinde com camiseta.</strong> Com 1 camiseta no carrinho, sai ${valor(b.com1)}. Com 2 ou mais, sai ${valor(b.com2)}. Vale 1 brinde por pedido.</p>`;
}

// Peças que o visitante abriu neste aparelho (mais recente primeiro). Fica só no navegador.
const CHAVE_VISTOS = 'paranoia-vistos';
function lerVistos() {
  try { return JSON.parse(localStorage.getItem(CHAVE_VISTOS)) || []; } catch { return []; }
}
function registrarVisto(id) {
  try { localStorage.setItem(CHAVE_VISTOS, JSON.stringify([id, ...lerVistos().filter((x) => x !== id)].slice(0, 20))); } catch { /* sem armazenamento */ }
}

// Complete o look: primeiro as peças que a pessoa já viu (a mais recente na frente).
// Quem ainda não viu nada recebe 2 roupas e 2 acessórios.
function completeOLook(p) {
  const europa = ehEuropa(p);
  const pode = (x) => x && x.id !== p.id && ehEuropa(x) === europa && !x.oculto && x.variantes.some((v) => aVenda(x, v));
  const vistos = lerVistos().map(produtoPorId).filter(pode);
  const roupas = estado.produtos.filter((x) => pode(x) && x.categoria !== 'acessorio');
  const acessorios = estado.produtos.filter((x) => pode(x) && x.categoria === 'acessorio');
  const padrao = [roupas[0], roupas[1], acessorios[0], acessorios[1], ...roupas.slice(2), ...acessorios.slice(2)].filter(Boolean);
  const lista = [];
  for (const x of [...vistos, ...padrao]) if (!lista.includes(x)) lista.push(x);
  return lista.slice(0, 4);
}

// Tabela de medidas: última foto de toda camiseta da loja Brasil (Guilherme, 25/12).
// Com Modelo escolhido, só a tabela daquele modelo; sem modelo, as duas.
const TABELA_MEDIDAS = { oversized: 'img/medidas/oversized.webp', basica: 'img/medidas/basica.webp' };
const tipoDeModelo = (t) => {
  const s = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /oversized/.test(s) ? 'oversized' : /basica/.test(s) ? 'basica' : '';
};
function fotosDeMedidas(p, modeloEscolhido) {
  if (p.categoria !== 'camiseta' || ehEuropa(p)) return [];
  const iMod = p.opcoes.findIndex((o) => o.nome === 'Modelo');
  let tipos;
  if (iMod >= 0) tipos = (modeloEscolhido ? [modeloEscolhido] : p.opcoes[iMod].valores).map(tipoDeModelo);
  else tipos = tipoDeModelo(p.nome_completo || p.nome) === 'oversized' || tipoDeModelo(p.id) === 'oversized' ? ['oversized'] : ['oversized', 'basica'];
  return [...new Set(tipos.filter(Boolean))].map((t) => ({ src: TABELA_MEDIDAS[t], alt: `Tabela de medidas da ${t === 'oversized' ? 'Oversized' : 'Básica'}` }));
}

function paginaProduto(id) {
  const p = produtoPorId(id);
  if (!p) return paginaNaoEncontrada();
  marcarSeo(`${tituloParaBusca(p)} | PARANOIA`, resumoSeo(textoComGramaturas(p, p.descricao) || descricaoAutomatica(p)), `/p/${p.id}`);
  // Escolha atual de cada opção (tamanho, cor, modelo). Opção com um valor só já vem marcada;
  // o Modelo começa no primeiro com estoque (ele define o preço). Cor/estampa e tamanho começam
  // sem marcação: sem cor marcada aparecem todas as fotos; marcada, só as dela (Guilherme, 26/12).
  const escolha = p.opcoes.map((o, i) => {
    if (o.valores.length === 1) return o.valores[0];
    if (o.nome !== 'Modelo') return '';
    return o.valores.find((val) => p.variantes.some((v) => aVenda(p, v) && v.valores[i] === val)) || '';
  });
  const varianteBase = () => (p.opcoes.length ? p.variantes.find((v) => v.valores.every((val, i) => val === escolha[i])) : p.variantes[0]);
  // Oversized com 170 g / 240 g ligado no app: o cliente escolhe (sem opção pré-marcada).
  let gramatura = '';
  const pedeGramatura = () => temGramatura(p, escolha);
  const varianteEscolhida = () => {
    const v = varianteBase();
    return v && pedeGramatura() && gramatura ? acharVariante(p, `${v.id}~${gramatura}`) : v;
  };
  const temEstoque = (i, valor) => p.variantes.some((v) => (p.em_breve ? aVenda({ ...p, em_breve: false }, v) : aVenda(p, v)) && v.valores[i] === valor && v.valores.every((val, j) => j === i || !escolha[j] || /tamanho/i.test(p.opcoes[j].nome) || val === escolha[j]));

  const { tipo, nome } = partesDoNome(p);
  const europa = ehEuropa(p);
  const roupa = ['camiseta', 'manga-longa', 'moletom'].includes(p.categoria);
  const relacionados = completeOLook(p);
  registrarVisto(p.id);
  // Fotos: com fotos escolhidas no app para a variação (até 3), aparecem só elas, na ordem dele;
  // sem escolha, todas. A tabela de medidas fica por último.
  const listaFotos = () => {
    const daVariacao = fotosDaVariacao(p, escolha);
    const fotos = (daVariacao.length ? daVariacao : p.imagens)
      .map((src, i) => ({ src, alt: textoDaFoto(p, src, p.imagens.indexOf(src)) }));
    // Prévia: a 1ª foto aparece duas vezes; a primeira é o recorte (só o modelo com a camiseta).
    const recorte = ''; // recortes desligados (Guilherme não gostou)
    return [...(recorte ? [{ src: recorte, alt: fotos[0].alt, recorte: true }] : []), ...fotos]; // medidas ficam na aba "Tabela de medidas"
  };
  // Prévia de teste (layout do vídeo): foto grande no meio, miniaturas à direita, nome da opção bem grande.
  const htmlFotos = (fotos) => fotos.map((f, i) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}" aria-pressed="${i === 0}"${f.recorte ? ' class="recorte"' : ''}><img src="${esc(f.recorte ? f.src : pequena(f.src))}" alt="${esc(f.alt)}" width="480" height="600" loading="lazy" decoding="async"></button>`).join('');
  let fotosAtuais = '';
  let fotoAtual = 0;
  const mostrarPrincipal = (i, animar) => {
    const fotos = listaFotos();
    fotoAtual = Math.max(0, Math.min(i, fotos.length - 1));
    const f = fotos[fotoAtual];
    const caixa = document.getElementById('pp3-foto');
    if (!caixa || !f) return;
    const velhas = [...caixa.querySelectorAll('img')];
    const img = Object.assign(new Image(), { src: f.src, alt: f.alt });
    if (!f.recorte) { img.setAttribute('srcset', `${pequena(f.src)} 480w, ${f.src} 960w`); img.sizes = '(max-width: 860px) 100vw, 40vw'; }
    caixa.classList.toggle('recorte', !!f.recorte);
    if (!velhas.length) img.fetchPriority = 'high';
    caixa.appendChild(img);
    document.querySelectorAll('#produto-fotos button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.i) === fotoAtual));
    if (!animar || matchMedia('(prefers-reduced-motion: reduce)').matches) { velhas.forEach((v) => v.remove()); return; }
    img.animate([{ opacity: 0, transform: 'translateX(5%)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => velhas.forEach((v) => v.remove());
  };
  const atualizarFotos = () => {
    const fotos = listaFotos();
    const assinatura = fotos.map((f) => f.src).join(' ');
    if (assinatura === fotosAtuais) return;
    const primeira = !fotosAtuais;
    fotosAtuais = assinatura;
    document.getElementById('produto-fotos').innerHTML = htmlFotos(fotos);
    mostrarPrincipal(0, !primeira);
    if (!primeira) voarContagem(document.getElementById('pp3-voo'));
  };
  // Cor/estampa com fotos próprias no app vira "Outras opções" (miniaturas), como na Remains.
  const iCor = p.opcoes.findIndex((o) => o.nome !== 'Modelo' && !/tamanho/i.test(o.nome) && o.valores.length > 1);
  const opcoesComFoto = iCor < 0 ? [] : p.opcoes[iCor].valores.map((val) => {
    const fotos = fotosDaVariacao(p, escolha.map((x, j) => (j === iCor ? val : x)));
    return { val, foto: fotos[0] };
  }).filter((o) => o.foto);
  const nomeLimpo = nome.replace(/^((camiseta|oversized|b[áa]sica|moletom|manga longa|regata)\s*[-•]?\s*)+/i, '') || nome;
  const nomeDaOpcao = () => (iCor >= 0 && escolha[iCor] ? bonito(escolha[iCor]) : nomeLimpo);
  let nomeAtual = '';
  const atualizarVisual = () => {
    document.querySelectorAll('#pp3-opcoes button').forEach((b) => b.setAttribute('aria-pressed', escolha[iCor] === b.dataset.valor));
    const n = nomeDaOpcao();
    if (n === nomeAtual) return;
    const trocou = !!nomeAtual;
    nomeAtual = n;
    // Nome da opção como o "Blended Fresh, Poured Cold" do vídeo: branco, negrito, numa linha só; diminui se não couber.
    const opEl = document.getElementById('pp3-opnome');
    opEl.textContent = n;
    opEl.style.fontSize = '';
    for (let t = innerWidth < 861 ? 26 : 30; t > 14 && opEl.scrollWidth > opEl.clientWidth; t--) opEl.style.fontSize = `${t}px`;
    giganteLinha(document.getElementById('pp3-gigante'), n);
    if (trocou && !matchMedia('(prefers-reduced-motion: reduce)').matches) ['pp3-opnome', 'pp3-gigante'].forEach((id) => document.getElementById(id).animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' }));
  };
  const descricao = p.descricao ? esc(textoComGramaturas(p, p.descricao)).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>') : '';
  const pctTres = estado.regras.desconto_quantidade?.find((f) => f.minimo === 3)?.percentual ?? 11;
  const pctQuatro = estado.regras.desconto_quantidade?.find((f) => f.minimo === 4)?.percentual ?? 12;
  // 1ª tela igual ao 2º vídeo de referência: nome gigante numa linha atrás, peça grande no meio saindo por baixo,
  // nome e descrição à esquerda, fotos + nome da opção + outras opções à direita. A compra fica logo abaixo.
  $conteudo.innerHTML = `
    <section class="pp3" aria-label="${esc(nome)}">
      <div class="pp3-gigante" aria-hidden="true"><div id="pp3-gigante"></div></div>
      <div class="pp3-centro">
        <div class="pp3-foto" id="pp3-foto" role="button" tabindex="0" aria-label="Ampliar foto"></div>
        <div class="pp3-voo" id="pp3-voo" aria-hidden="true"></div>
      </div>
      <div class="pp3-esq">
        ${europa ? '<a class="pp3-colecao" href="#/eu-collection">Europe Collection</a>' : ''}
        <h1 class="pp3-titulo">${esc(nomeLimpo)}</h1>
        ${p.em_breve ? '<span class="selo-produto">Em breve</span>' : p.promocao ? `<span class="selo-produto">${seloPromocao(p)}</span>` : p.novidade ? '<span class="selo-produto">Novidade</span>' : ''}
        ${descricao ? `<p class="pp3-desc curta" id="pp3-desc">${descricao}</p>` : ''}
        <div class="pp3-acao"><a class="botao" href="#pp3-compra" id="pp3-ir">Escolher e comprar</a><span class="pp3-preco" id="pp3-preco"></span></div>
      </div>
      <div class="pp3-dir">
        <div class="pp3-fotos" id="produto-fotos"></div>
        <div class="pp3-opnome" id="pp3-opnome"></div>
        ${opcoesComFoto.length > 1 ? `<div class="pp3-opcoes" id="pp3-opcoes">${opcoesComFoto.map((o) => `<button type="button" data-valor="${esc(o.val)}" aria-label="${esc(bonito(o.val))}" aria-pressed="false"><img src="${esc(pequena(o.foto))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
    </section>
    <section class="pp3-compra" id="pp3-compra">
      <div class="pp3-caixa produto-info">
        <div class="pp3-caixa-topo"><h2>${esc(nome)}</h2><div id="bloco-preco">${blocoPreco(p.preco, true, p, p.preco_original)}</div></div>
        <div id="opcoes"></div>
        <div id="aviso-estoque"></div>
        <p class="erro" id="erro-escolha" hidden></p>
        <button class="botao pp3-comprar" id="comprar">Adicionar ao carrinho</button>
        ${descricao ? `<details class="pp3-aba"><summary>Descrição</summary><p class="descricao">${descricao}</p></details>` : ''}
      </div>
      <div class="pp3-lado">
        <ul class="qualidade pp3-destaques" id="destaques" hidden></ul>
        <div class="pp3-abas">
          ${europa
            ? '<details class="pp3-aba" open><summary>Envio pela Europa</summary><p>Feita sob encomenda e enviada de dentro da Europa (Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido). Não enviamos esta peça para o Brasil.</p></details>'
            : `<details class="pp3-aba frete" id="aba-frete"><summary>Frete e prazo</summary>
            <form id="form-frete">
              <input class="campo" id="cep-produto" inputmode="numeric" autocomplete="postal-code" placeholder="Seu CEP" maxlength="9" value="${esc(estado.cepProduto)}" aria-label="CEP">
              <button class="botao">Calcular</button>
            </form>
            <div id="resultado-frete"></div>
            <p class="nota">${avisoProducao()}</p>
            <a class="nota" href="https://buscacepinter.correios.com.br/" target="_blank" rel="noopener">Não sei meu CEP</a>
          </details>`}
          ${roupa && !europa ? '<details class="pp3-aba" id="aba-medidas"><summary>Tabela de medidas</summary><div id="medidas-conteudo"></div></details>' : ''}
          <details class="ficha pp3-aba" id="ficha" hidden><summary>Ficha técnica</summary><ul id="ficha-lista"></ul></details>
          <details class="pp3-aba"><summary>Pagamento e descontos</summary>
            ${europa ? '<p>Cartão ou PayPal, em euro.</p>' : `<p>Pix, boleto ou cartão em até ${parcelas()}x sem juros.</p>${bandeiras(BANDEIRAS_BR)}${p.categoria === 'camiseta' ? `<p class="dica-desconto">Leve 3 camisetas e pague ${pctTres}% menos. 4 ou mais: ${pctQuatro}%.</p>` : ''}`}
            ${textoBrinde(p)}
          </details>
          <details class="pp3-aba"><summary>Trocas e produção</summary>
            <p>Produção em até ${diasProducao()} dias úteis. Troca em até 7 dias depois de receber. Pagamento seguro.</p>
            <a class="nota" href="#/trocas">Ver trocas e envio</a>
          </details>
        </div>
      </div>
    </section>
    ${relacionados.length ? `<section class="secao relacionados"><div class="secao-titulo"><h2>Complete o look</h2></div><div class="grade">${relacionados.map(card).join('')}</div></section>` : ''}
    <div class="barra-compra" id="barra-compra"><div><strong id="preco-barra"></strong><small id="pix-barra"></small></div><button class="botao" id="comprar-barra">Comprar</button></div>`;
  document.getElementById('pp3-ir').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('pp3-compra').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  document.getElementById('aba-medidas')?.addEventListener('toggle', (e) => {
    if (!e.currentTarget.open) return;
    const iM = p.opcoes.findIndex((o) => o.nome === 'Modelo');
    document.getElementById('medidas-conteudo').innerHTML = fotosDeMedidas(p, iM >= 0 ? escolha[iM] : '').map((f) => `<img src="${esc(f.src)}" alt="${esc(f.alt)}" loading="lazy">`).join('') || '<p class="nota">Escolha o modelo para ver as medidas.</p>';
  });
  
  document.getElementById('produto-fotos').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; e.stopPropagation(); mostrarPrincipal(Number(b.dataset.i), true); });
  const ampliar = () => abrirVisor(listaFotos(), fotoAtual);
  const palco = document.getElementById('pp3-foto');
  palco.addEventListener('click', ampliar);
  palco.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ampliar(); } });
  // Destaques: parado fica igual à loja; tocar no celular estica o box da cor (como o hover no computador).
  document.getElementById('destaques').addEventListener('click', (e) => { const li = e.target.closest('li'); if (!li) return; const ativo = li.classList.contains('ativo'); li.parentElement.querySelectorAll('li').forEach((x) => x.classList.remove('ativo')); if (!ativo) li.classList.add('ativo'); });

  // Modelo (Básica/Oversized) vem primeiro; cor e outras opções mostram só o que existe naquele modelo,
  // do jeito que está cadastrado na Nuvemshop. O preço muda só pelo modelo.
  const iMod = p.opcoes.findIndex((o) => o.nome === 'Modelo');
  const ordem = iMod >= 0 ? [iMod, ...p.opcoes.map((_, i) => i).filter((i) => i !== iMod && !/tamanho/i.test(p.opcoes[i].nome)), ...p.opcoes.map((_, i) => i).filter((i) => /tamanho/i.test(p.opcoes[i].nome))] : p.opcoes.map((_, i) => i);
  const existe = (i, val) => p.variantes.some((v) => v.valores[i] === val && (iMod < 0 || i === iMod || !escolha[iMod] || v.valores[iMod] === escolha[iMod]));
  const ajustarAoModelo = () => {
    p.opcoes.forEach((o, i) => {
      if (i === iMod || /tamanho/i.test(o.nome) || !escolha[i] || existe(i, escolha[i])) return;
      escolha[i] = o.valores.find((val) => existe(i, val) && temEstoque(i, val)) || o.valores.find((val) => existe(i, val)) || '';
    });
  };
  ajustarAoModelo();
  const blocoGramatura = () => (pedeGramatura() ? `
      <div class="linha-rotulo"><span class="rotulo" id="rotulo-gramatura">Gramatura${gramatura ? `: <b>${gramatura.replace('g', ' g')}</b>` : ''}</span></div>
      <div class="tamanhos" role="group" aria-labelledby="rotulo-gramatura">
        ${GRAMATURAS.map((g) => `<button type="button" data-gramatura="${g}" data-som="tecla" aria-pressed="${gramatura === g}">${g.replace('g', ' g')}</button>`).join('')}
      </div>
      <p class="nota nota-gramatura">170 g: mais leve e fresca. 240 g: mais grossa e encorpada.</p>` : '');
  const desenharOpcoes = () => {
    const iTam = ordem.find((i) => /tamanho/i.test(p.opcoes[i].nome));
    document.getElementById('opcoes').innerHTML = ordem.map((i) => {
      const o = p.opcoes[i];
      const tamanho = /tamanho/i.test(o.nome);
      const doModelo = iMod >= 0 && i !== iMod && !tamanho && escolha[iMod] ? ` da ${esc(bonito(escolha[iMod]))}` : '';
      const valores = o.valores.filter((val) => tamanho || existe(i, val));
      return `${i === iTam ? blocoGramatura() : ''}
      <div class="linha-rotulo"><span class="rotulo" id="rotulo-op-${i}">${esc(o.nome)}${doModelo}${escolha[i] && valores.length > 1 && !tamanho ? `: <b>${esc(bonito(escolha[i]))}</b>` : ''}</span>
</div>
      <div class="tamanhos" role="group" aria-labelledby="rotulo-op-${i}">
        ${valores.map((val) => `<button type="button" data-op="${i}" data-valor="${esc(val)}" data-som="tecla" aria-pressed="${escolha[i] === val}" ${temEstoque(i, val) ? '' : `class="esgotado" aria-label="${esc(bonito(val))}, esgotado"`}>${esc(bonito(val))}</button>`).join('')}
      </div>`;
    }).join('') + (iTam === undefined ? blocoGramatura() : '');
    document.querySelectorAll('#opcoes button').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.gramatura) {
        gramatura = b.dataset.gramatura;
        document.getElementById('erro-escolha').hidden = true;
        desenharOpcoes();
        return;
      }
      const op = Number(b.dataset.op);
      // Tocar de novo na cor/estampa marcada desmarca (volta a mostrar todas as fotos). Modelo não desmarca.
      escolha[op] = op !== iMod && escolha[op] === b.dataset.valor && p.opcoes[op].valores.length > 1 ? '' : b.dataset.valor;
      if (Number(b.dataset.op) === iMod) ajustarAoModelo();
      document.getElementById('erro-escolha').hidden = true;
      desenharOpcoes();
    }));
    // Preço das variações que combinam com o que já foi escolhido (o modelo muda o preço).
    const candidatas = p.variantes.filter((v) => v.valores.every((val, i) => !escolha[i] || val === escolha[i]));
    const preco = candidatas.length ? Math.min(...candidatas.map((v) => v.preco)) : p.preco;
    document.getElementById('bloco-preco').innerHTML = blocoPreco(preco, true, p, precoAntigo(candidatas, preco));
    document.getElementById('preco-barra').textContent = europa ? dinheiro(precoEuro(p), 'EUR') : brl(preco);
    document.getElementById('pp3-preco').textContent = document.getElementById('preco-barra').textContent;
    const iModelo = p.opcoes.findIndex((o) => o.nome === 'Modelo');
    desenharDestaques(p, iModelo >= 0 ? escolha[iModelo] : '');
    atualizarFotos();
    atualizarVisual();
    document.getElementById('pix-barra').textContent = !europa && pctPix() ? `${brl(precoPix(preco))} no Pix` : '';
    desenharAvisoEstoque(p, p.opcoes.some((o, i) => !escolha[i]) ? null : varianteEscolhida());
  };
  document.getElementById('pp3-opcoes')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-valor]');
    if (!b) return;
    escolha[iCor] = b.dataset.valor;
    document.getElementById('erro-escolha').hidden = true;
    desenharOpcoes();
  });
  desenharOpcoes();
  voarContagem(document.getElementById('pp3-voo'));
  const aoRedimensionar = () => { if (!document.getElementById('pp3-opnome')) { removeEventListener('resize', aoRedimensionar); return; } nomeAtual = ''; atualizarVisual(); };
  addEventListener('resize', aoRedimensionar);

  const faltando = () => p.opcoes.find((o, i) => !escolha[i]) || (pedeGramatura() && !gramatura ? { nome: 'a gramatura (170 g ou 240 g)' } : null);
  const adicionar = () => {
    const falta = faltando();
    const erro = document.getElementById('erro-escolha');
    if (falta) { erro.textContent = `Escolha ${falta.nome.toLowerCase()}.`; erro.hidden = false; return false; }
    const v = varianteEscolhida();
    if (!v || !aVenda(p, v)) { erro.textContent = 'Essa combinação esgotou. Escolha outra.'; erro.hidden = false; return false; }
    if (conflitoDeLoja(p)) { erro.textContent = conflitoDeLoja(p); erro.hidden = false; return false; }
    adicionarItem(p, v);
    return true;
  };
  document.getElementById('comprar').addEventListener('click', adicionar);

  const barra = document.getElementById('barra-compra');
  const observador = new IntersectionObserver(([e]) => barra.classList.toggle('visivel', !e.isIntersecting && e.boundingClientRect.top < 0));
  observador.observe(document.getElementById('comprar'));
  document.getElementById('comprar-barra').addEventListener('click', () => {
    if (faltando()) { document.getElementById('opcoes').scrollIntoView({ block: 'center' }); adicionar(); return; }
    adicionar();
  });

  if (europa) return;
  document.getElementById('form-frete').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cep = document.getElementById('cep-produto').value;
    estado.cepProduto = cep;
    const alvo = document.getElementById('resultado-frete');
    alvo.innerHTML = '<p class="nota">Calculando…</p>';
    try {
      // Junta com o que já está no carrinho, para o frete grátis aparecer certo.
      const v = varianteEscolhida() || p.variantes.find((x) => aVenda(p, x));
      const opcoes = await calcularFrete({ pais: 'BR', cep }, [...itensDoCarrinho(), { id: p.id, variante: v.id, qtd: 1 }]);
      alvo.innerHTML = listaFrete(opcoes);
    } catch (erro) {
      alvo.innerHTML = `<p class="erro">${esc(erro.message)}</p>`;
    }
  });
  mascaraCep(document.getElementById('cep-produto'));
}

const seloFrete = (marcas, o) => (marcas[o.id] ? ` <em class="selo-frete">${marcas[o.id]}</em>` : '');

function listaFrete(opcoes) {
  const marcas = destaquesFrete(opcoes);
  return `<ul class="opcoes-frete">${opcoes.map((o) => `<li><span>${esc(o.nome)}${seloFrete(marcas, o)}<br><small>${esc(prazoTexto(o))}</small></span><span>${o.gratis ? '<b class="gratis">Grátis</b>' : dinheiro(o.preco, o.moeda)}</span></li>`).join('')}</ul>
    ${opcoes.some((o) => o.demonstracao) ? '<p class="nota">Valores de demonstração. Na loja no ar aparecem as transportadoras e os preços reais do Melhor Envio.</p>' : ''}`;
}

// ---------- carrinho abandonado ----------

const CHAVE_LEMBRETE = 'paranoia-lembrete';
// Só guarda o carrinho no servidor se a pessoa marcar a caixinha. Desmarcar apaga.
function ligarLembreteDeCarrinho(form) {
  if (MODO_DEMO) return;
  const $email = form.querySelector('#email-checkout');
  const $caixa = form.querySelector('#lembrete');
  let enviado = '';
  const mandar = () => {
    const email = $email.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    const consentimento = $caixa.checked;
    const assinatura = `${email}|${consentimento}|${JSON.stringify(itensDoCarrinho())}`;
    if (assinatura === enviado || (!consentimento && !enviado)) return;
    enviado = assinatura;
    fetch(`${API}/api/carrinho`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ email, nome: form.nome.value, itens: itensDoCarrinho(), consentimento }),
    }).catch(() => {});
  };
  $email.addEventListener('change', mandar);
  form.nome.addEventListener('change', () => { enviado = ''; mandar(); });
  $caixa.addEventListener('change', () => { localStorage.setItem(CHAVE_LEMBRETE, $caixa.checked ? 'sim' : 'nao'); mandar(); });
  if ($caixa.checked) mandar();
}

// Link do e-mail de lembrete: #/carrinho?voltar=<id> refaz o carrinho neste aparelho.
async function recuperarCarrinho(id) {
  try {
    const r = await fetch(`${API}/api/carrinho/${encodeURIComponent(id)}`);
    const dados = await r.json();
    if (!r.ok) { avisar(dados.erro || 'Este carrinho já expirou.'); return; }
    for (const i of dados.itens) {
      const ja = estado.carrinho.find((x) => x.id === i.id && x.variante === i.variante);
      if (ja) ja.qtd = Math.max(ja.qtd, i.qtd);
      else if (produtoPorId(i.id)) estado.carrinho.push({ id: i.id, variante: i.variante, qtd: i.qtd });
    }
    salvarCarrinho();
    avisar('Suas peças voltaram para o carrinho.');
  } catch { avisar('Não deu para recuperar o carrinho agora.'); }
}

// Dica do brinde no carrinho: quanto falta para o brinde sair mais barato ou grátis.
function dicaBrinde(conta) {
  const brindes = conta.linhas.filter((l) => l.brinde && !l.colecao);
  if (!brindes.length) return '';
  const nomes = [...new Set(brindes.map((l) => l.nome))].join(', ');
  const valor = (v) => (v > 0 ? `por ${brl(v)}` : 'grátis');
  if (!conta.camisetas) return `<p class="dica-desconto">Com 1 camiseta no carrinho, 1 brinde (${esc(nomes)}) sai ${valor(brindes[0].brinde.com1)}. Com 2 ou mais, sai ${valor(brindes[0].brinde.com2)}.</p>`;
  if (conta.camisetas === 1 && brindes.some((l) => l.brinde.com2 < l.brinde.com1)) return `<p class="dica-desconto">Leve mais 1 camiseta e ${esc(nomes)} sai ${valor(brindes[0].brinde.com2)}.</p>`;
  return '';
}

async function paginaCarrinho() {
  document.title = 'Carrinho | PARANOIA';
  const voltar = parametrosDaUrl().get('voltar');
  if (voltar && !MODO_DEMO) { await recuperarCarrinho(voltar); history.replaceState(null, '', '#/carrinho'); }
  const linhas = estado.carrinho.map((item, i) => { const p = produtoPorId(item.id); return { item, i, p, v: acharVariante(p, item.variante) }; }).filter((l) => l.p && l.v);
  if (!linhas.length) {
    $conteudo.innerHTML = `<section class="pagina"><h1>Carrinho</h1><p class="vazio">Seu carrinho tá vazio. Igual a alma.</p><p><a class="botao curto" href="#/">Ver a coleção</a></p></section>`;
    return;
  }
  // Com peça da Europe Collection, o carrinho inteiro passa a ser em euro.
  const temEuropa = linhas.some(({ p }) => ehEuropa(p));
  const misturado = temEuropa && linhas.some(({ p }) => !ehEuropa(p));
  const moeda = temEuropa ? 'EUR' : 'BRL';
  const conta = calcularCarrinho(estado.regras, itensComProduto(itensDoCarrinho()), { moeda, brinde: estado.brinde });
  const limite = estado.regras.frete_gratis_acima;
  const falta = Math.max(0, limite - conta.totalProdutos);
  const progresso = Math.min(100, (conta.totalProdutos / limite) * 100);
  const linhaDaConta = (l) => conta.linhas.find((x) => x.id === l.p.id && x.variante === l.v.id);
  const precoLinha = (l) => linhaDaConta(l).preco * l.item.qtd;
  const valorLinha = (l) => {
    const c = linhaDaConta(l);
    const antigo = moeda === 'EUR' ? l.v.precos_exterior_original?.EUR : l.v.preco_original;
    if (c.precoBrinde == null) return `${antigo != null ? `<s>${dinheiro(antigo * l.item.qtd, moeda)}</s> ` : ''}${dinheiro(precoLinha(l), moeda)}`;
    const comBrinde = c.precoBrinde + c.preco * (l.item.qtd - 1);
    return `<s>${dinheiro(precoLinha(l), moeda)}</s> ${comBrinde > 0 ? dinheiro(comBrinde, moeda) : 'Grátis'}<small class="selo-brinde">Brinde</small>`;
  };
  $conteudo.innerHTML = `
    <section class="pagina">
      <h1>Carrinho</h1>
      ${misturado ? '<p class="erro">A Europe Collection e a loja do Brasil são compradas separadamente. Remova as peças de uma das duas para continuar.</p>' : ''}
      ${temEuropa ? '<p class="dica-desconto">Seu carrinho tem peça da Europe Collection, então os valores estão em euro e a entrega é só para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.</p>' : `
      <div class="barra-frete" role="status">
        <p>${falta > 0 ? `Faltam <strong>${brl(falta)}</strong> para o frete grátis.` : '<strong>Frete grátis liberado.</strong> Pelo menos uma coisa deu certo hoje.'}</p>
        <div class="barra-frete-trilho"><div style="width:${progresso}%"></div></div>
      </div>`}
      ${conta.proximaFaixa ? `<p class="dica-desconto">Leve mais ${conta.proximaFaixa.faltam} camiseta${conta.proximaFaixa.faltam > 1 ? 's' : ''} e ganhe ${conta.proximaFaixa.percentual}% de desconto em todas.</p>` : ''}
      ${temEuropa ? '' : dicaBrinde(conta)}
      ${linhas.map((l) => `
        <div class="carrinho-linha">
          <a href="/p/${l.p.id}"><img src="${esc(pequena(fotoDaVariacao(l.p, l.v.valores) || l.p.miniatura))}" alt="${esc(l.p.nome)}"></a>
          <div>
            <h3>${esc(partesDoNome(l.p).nome)}</h3>
            <p>${esc(bonito([partesDoNome(l.p).tipo, ...l.v.valores].filter(Boolean).join(', ')))}</p>
            <div class="qtd"><button data-menos="${l.i}" aria-label="Diminuir">−</button><span>${l.item.qtd}</span><button data-mais="${l.i}" aria-label="Aumentar">+</button></div>
            <button class="remover" data-remover="${l.i}">Remover</button>
          </div>
          <strong>${valorLinha(l)}</strong>
        </div>`).join('')}
      <div class="carrinho-acoes">
        <div class="resumo">
          <div><span>Subtotal</span><span>${dinheiro(conta.subtotal, moeda)}</span></div>
          ${conta.descontoBrinde ? `<div class="desconto"><span>Brinde com camiseta</span><span>−${brl(conta.descontoBrinde)}</span></div>` : ''}
          ${conta.descontoQuantidade ? `<div class="desconto"><span>${conta.percentualQuantidade}% de desconto por quantidade</span><span>−${dinheiro(conta.descontoQuantidade, moeda)}</span></div>` : ''}
          <div><span>Frete</span><span>${temEuropa || falta > 0 ? 'calculado no próximo passo' : 'grátis'}</span></div>
          <div class="total"><span>Total</span><span>${dinheiro(conta.totalProdutos, moeda)}</span></div>
          ${pctPix() && !temEuropa ? `<div><span>No Pix</span><span class="marca">${brl(precoPix(conta.totalProdutos))}</span></div>` : ''}
        </div>
        ${temEuropa || misturado ? '' : `<div class="frete frete-carrinho">
          <span class="rotulo" style="margin-top:0">Calcular frete e prazo</span>
          <form id="form-frete">
            <input class="campo" id="cep-carrinho" inputmode="numeric" autocomplete="postal-code" placeholder="Seu CEP" maxlength="9" value="${esc(estado.cepProduto)}" aria-label="CEP">
            <button class="botao">Calcular</button>
          </form>
          <div id="resultado-frete"></div>
        </div>`}
        ${misturado ? '' : '<a class="botao" href="#/checkout">Finalizar compra</a>'}
        <p><a class="nota" href="#/">Continuar comprando</a></p>
      </div>
    </section>`;

  const $formFrete = document.getElementById('form-frete');
  if ($formFrete) {
    const $cepCarrinho = document.getElementById('cep-carrinho');
    mascaraCep($cepCarrinho);
    const calcular = async () => {
      estado.cepProduto = $cepCarrinho.value;
      const alvo = document.getElementById('resultado-frete');
      alvo.innerHTML = '<p class="nota">Calculando…</p>';
      try {
        alvo.innerHTML = listaFrete(await calcularFrete({ pais: 'BR', cep: $cepCarrinho.value }, itensDoCarrinho()));
      } catch (erro) {
        alvo.innerHTML = `<p class="erro">${esc(erro.message)}</p>`;
      }
    };
    $formFrete.addEventListener('submit', (e) => { e.preventDefault(); calcular(); });
    if (limparCep(estado.cepProduto).length === 8) calcular();
  }

  $conteudo.querySelectorAll('[data-mais],[data-menos],[data-remover]').forEach((b) => b.addEventListener('click', () => {
    const { mais, menos, remover } = b.dataset;
    if (mais) estado.carrinho[mais].qtd = Math.min(10, estado.carrinho[mais].qtd + 1);
    if (menos) estado.carrinho[menos].qtd = Math.max(1, estado.carrinho[menos].qtd - 1);
    if (remover) estado.carrinho.splice(Number(remover), 1);
    salvarCarrinho();
    paginaCarrinho();
  }));
}

// Loja do Brasil entrega só no Brasil; a Europe Collection, só nos países da Printful.
function paisesDoCarrinho() {
  const europa = estado.carrinho.some((i) => { const p = produtoPorId(i.id); return p && ehEuropa(p); });
  return europa ? PAISES.filter(([c]) => PAISES_EUROPA.includes(c)) : PAISES.filter(([c]) => c === 'BR');
}

const CHAVE_ENDERECO = 'paranoia-endereco';
const CAMPOS_SALVOS = ['email', 'nome', 'telefone', 'cep', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado'];
function paginaCheckout() {
  document.title = 'Finalizar compra | PARANOIA';
  if (!estado.carrinho.length || new Set(estado.carrinho.map((i) => ehEuropa(produtoPorId(i.id) || {}))).size > 1) { location.hash = '#/carrinho'; return; }
  const falhou = parametrosDaUrl().get('falhou');
  estado.freteCheckout = null;
  $conteudo.innerHTML = `
    <section class="pagina">
      <h1>Finalizar compra</h1>
      ${falhou ? '<p class="erro">O pagamento não foi concluído. Você pode tentar de novo.</p>' : ''}
      <div class="checkout">
        <form id="form-checkout" novalidate>
          <fieldset>
            <legend>1. Seus dados</legend>
            <label><span>E-mail</span><input class="campo" name="email" id="email-checkout" type="email" autocomplete="email" required value="${esc(contaSalva()?.email || '')}"></label>
            <label class="consentimento"><input type="checkbox" name="lembrete" id="lembrete" ${localStorage.getItem(CHAVE_LEMBRETE) === 'sim' ? 'checked' : ''}><span>Se eu não terminar a compra, pode me mandar <b>um</b> lembrete por e-mail com estas peças. <a href="#/privacidade">Privacidade</a></span></label>
            <div class="linha-campos">
              <label><span>Nome completo</span><input class="campo" name="nome" autocomplete="name" required value="${esc(contaSalva()?.nome || '')}"></label>
              <label><span>Celular / WhatsApp</span><input class="campo" name="telefone" type="tel" autocomplete="tel"></label>
            </div>
          </fieldset>
          <fieldset>
            <legend>2. Entrega</legend>
            <label><span>País</span><select class="campo" name="pais" id="pais">${paisesDoCarrinho().map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select></label>
            <div class="linha-campos">
              <label><span id="rotulo-cep">CEP</span><input class="campo" name="cep" id="cep" autocomplete="postal-code" inputmode="numeric" required><small class="nota" id="msg-cep" aria-live="polite"></small></label>
              <label class="so-brasil"><span id="rotulo-cpf">CPF</span><input class="campo" name="documento" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="000.000.000-00"></label>
            </div>
            <label class="so-entrega"><span id="rotulo-endereco">Rua ou avenida</span><input class="campo" name="endereco" id="endereco" autocomplete="address-line1" required></label>
            <div class="linha-campos so-brasil so-entrega campos-numero">
              <label><span>Número</span><input class="campo" name="numero" id="numero" autocomplete="off" required placeholder="ou s/n"></label>
              <label><span>Complemento <small>(opcional)</small></span><input class="campo" name="complemento" id="complemento" autocomplete="address-line2" placeholder="apto, bloco, fundos"></label>
            </div>
            <label class="so-brasil so-entrega"><span>Bairro</span><input class="campo" name="bairro" id="bairro" autocomplete="address-level3"></label>
            <div class="linha-campos">
              <label><span>Cidade</span><input class="campo" name="cidade" id="cidade" autocomplete="address-level2" required></label>
              <label><span>Estado</span><input class="campo" name="estado" id="uf" autocomplete="address-level1"></label>
            </div>
          </fieldset>
          <fieldset id="brindes-checkout" class="brindes-checkout" hidden></fieldset>
          <fieldset>
            <legend>3. Frete</legend>
            <p class="nota aviso-producao">${avisoProducao()}</p>
            <div id="opcoes-frete" class="escolhas"><p class="nota">Preencha o CEP para ver as opções.</p></div>
          </fieldset>
          <fieldset>
            <legend>4. Pagamento</legend>
            <div class="escolhas" id="forma-pagamento"></div>
            <div class="cupom-linha">
              <label><span class="sr">Cupom de desconto</span><input class="campo" id="cupom" data-som-digitar placeholder="Cupom de desconto" autocomplete="off" autocapitalize="characters"></label>
              <button type="button" id="aplicar-cupom">Aplicar</button>
            </div>
            <p class="nota" id="msg-cupom" aria-live="polite"></p>
          </fieldset>
          <p class="erro" id="erro-checkout" hidden></p>
          <button class="botao" id="pagar">Continuar para o pagamento</button>
          <div id="bandeiras-checkout"></div>
          <p class="nota" id="nota-pagamento">Você paga aqui mesmo, sem sair da loja. O cartão é processado pelo Mercado Pago (Brasil) ou pelo PayPal (exterior), e a loja não vê os dados dele.</p>
          <div class="area-pagamento" id="area-pagamento" hidden></div>
          <button type="button" class="botao-sec" id="alterar-pedido" hidden>Alterar dados ou forma de pagamento</button>
        </form>
        <aside class="caixa-resumo" id="resumo-checkout"></aside>
      </div>
    </section>`;

  const form = document.getElementById('form-checkout');
  const $pais = document.getElementById('pais');
  ligarLembreteDeCarrinho(form);
  const $cep = document.getElementById('cep');
  ultimoCepBuscado = '';
  mascaraCep($cep);

  const atualizarPais = () => {
    const br = $pais.value === 'BR';
    document.getElementById('rotulo-cep').textContent = br ? 'CEP' : 'Código postal';
    document.getElementById('rotulo-endereco').textContent = br ? 'Rua ou avenida' : 'Endereço completo (rua, número, complemento)';
    $cep.inputMode = br ? 'numeric' : 'text';
    form.querySelectorAll('.so-brasil').forEach((el) => { el.hidden = !br; });
    const moeda = moedaDoPais(estado.tabelaFrete, $pais.value);
    document.getElementById('forma-pagamento').innerHTML = br
      ? `<label class="escolha"><input type="radio" name="pagamento" value="pix" checked><span>Pix<small>${pctPix() ? `${pctPix()}% de desconto, aprovado na hora` : 'Aprovado na hora'}</small></span><span class="valor" id="valor-pix"></span></label>
         <label class="escolha"><input type="radio" name="pagamento" value="mercadopago"><span>Cartão de crédito<small><span class="marca">${parcelas()}x sem juros</span> ou até ${estado.regras.parcelas_max}x</small></span></label>
         <label class="escolha"><input type="radio" name="pagamento" value="boleto"><span>Boleto<small>Compensa em até 3 dias úteis</small></span></label>`
      : `<label class="escolha"><input type="radio" name="pagamento" value="paypal" checked><span>Cartão ou PayPal<small>Valores em ${moeda === 'EUR' ? 'euro' : 'dólar'}. ${temEuropaNoCarrinho() ? 'Enviado de dentro da Europa, sem taxa de importação.' : 'Taxas de importação, se houver, são pagas na entrega.'}</small></span></label>`;
    const rotuloCpf = () => {};
    document.querySelectorAll('[name=pagamento]').forEach((r) => r.addEventListener('change', () => { rotuloCpf(); resumoCheckout(); }));
    rotuloCpf();
    document.getElementById('bandeiras-checkout').innerHTML = bandeiras(br ? BANDEIRAS_BR : BANDEIRAS_EXTERIOR);
    estado.freteCheckout = null;
    atualizarFrete();
  };

  // Brindes: acessórios marcados no app como brinde, com o preço cheio riscado e o preço com camiseta.
  const desenharBrindes = () => {
    const alvo = document.getElementById('brindes-checkout');
    const itens = itensComProduto(itensDoCarrinho());
    const temEuropa = itens.some((i) => ehEuropa(i.produto));
    const camisetas = itens.filter((i) => i.produto.categoria === 'camiseta' && !ehEuropa(i.produto)).reduce((t, i) => t + i.qtd, 0);
    const lista = estado.produtos.filter((p) => !ehEuropa(p) && p.variantes.some((v) => aVenda(p, v) && precosDoBrinde(p, v)));
    if ($pais.value !== 'BR' || temEuropa || !camisetas || !lista.length) { alvo.hidden = true; alvo.innerHTML = ''; return; }
    // Qual item está levando o desconto agora (o escolhido, ou o automático), para marcar na lista.
    const atual = calcularCarrinho(estado.regras, itensComProduto(itensDoCarrinho()), { brinde: estado.brinde }).linhas.find((l) => l.precoBrinde != null);
    const escolhido = !!atual;
    alvo.hidden = false;
    alvo.innerHTML = `<legend>Brindes com a camiseta</legend>
      <p class="nota">${camisetas >= 2 ? 'Com 2 ou mais camisetas' : 'Com 1 camiseta'}, escolha 1 brinde, que sai pelo preço da direita.</p>
      <div class="escolhas">
      ${lista.flatMap((p) => p.variantes.filter((v) => aVenda(p, v) && precosDoBrinde(p, v)).map((v) => ({ p, v })))
        // Ordem alfabética fixa: o item marcado não muda de lugar.
        .sort((a, b) => `${partesDoNome(a.p).nome} ${a.v.valores.join(' ')}`.localeCompare(`${partesDoNome(b.p).nome} ${b.v.valores.join(' ')}`, 'pt-BR', { numeric: true }))
        .map(({ p, v }) => {
        const b = precosDoBrinde(p, v);
        const especial = camisetas >= 2 ? b.com2 : b.com1;
        const nomeVariante = v.valores.length ? bonito(v.valores.join(', ')) : '';
        const marcado = !!atual && atual.id === p.id && atual.variante === v.id;
        const jaTem = estado.carrinho.some((i) => i.id === p.id && i.variante === v.id && !i.doBrinde);
        return `<label class="escolha brinde-item"><input type="radio" name="brinde" data-brinde="${esc(p.id)}" data-variante="${esc(v.id)}" ${marcado ? 'checked' : ''}>
          <img src="${esc(pequena(p.miniatura))}" alt="" width="48" height="60" loading="lazy">
          <span>${esc(partesDoNome(p).nome)}${nomeVariante ? `<small>${esc(nomeVariante)}</small>` : ''}${jaTem ? '<small class="selo-brinde">Já está no seu carrinho</small>' : ''}</span>
          <span class="valor"><s>${brl(v.preco)}</s> <b class="${especial > 0 ? '' : 'gratis'}">${especial > 0 ? brl(especial) : 'Grátis'}</b></span></label>`;
      }).join('')}
      <label class="escolha"><input type="radio" name="brinde" id="sem-brinde" ${escolhido ? '' : 'checked'}><span>Não quero nenhum<small>Vai só a camiseta, com os adesivos.</small></span></label>
      </div>`;
    // Redesenha mantendo o item clicado no mesmo lugar da tela.
    const mudou = (el) => {
      const chave = el?.dataset.variante || el?.id;
      const antes = el?.getBoundingClientRect().top;
      salvarCarrinho(); desenharBrindes();
      const depois = chave && alvo.querySelector(`[data-variante="${CSS.escape(chave)}"], #${CSS.escape(chave)}`);
      if (depois && antes != null) window.scrollBy(0, depois.getBoundingClientRect().top - antes);
      atualizarFrete({ semBrindes: true });
    };
    alvo.querySelectorAll('[data-brinde]').forEach((c) => c.addEventListener('change', () => {
      const p = produtoPorId(c.dataset.brinde);
      const chave = `${p.id}|${c.dataset.variante}`;
      // Sai só o brinde que veio desta lista; o que a pessoa pôs no carrinho fica (a preço cheio, se não for o brinde).
      estado.carrinho = estado.carrinho.filter((i) => !i.doBrinde || `${i.id}|${i.variante}` === chave);
      if (!estado.carrinho.some((i) => `${i.id}|${i.variante}` === chave)) estado.carrinho.push({ id: p.id, variante: c.dataset.variante, qtd: 1, doBrinde: true });
      escolherBrinde(chave);
      mudou(c);
    }));
    document.getElementById('sem-brinde').addEventListener('change', (ev) => {
      estado.carrinho = estado.carrinho.filter((i) => !i.doBrinde);
      escolherBrinde('nenhum');
      mudou(ev.currentTarget);
    });
  };

  const atualizarFrete = async ({ semBrindes = false } = {}) => {
    const alvo = document.getElementById('opcoes-frete');
    if (!semBrindes) desenharBrindes();
    const br = $pais.value === 'BR';
    if (br && limparCep($cep.value).length !== 8) {
      alvo.innerHTML = '<p class="nota">Preencha o CEP para ver as opções.</p>';
      return resumoCheckout();
    }
    alvo.innerHTML = '<p class="nota">Calculando frete…</p>';
    try {
      const opcoes = await calcularFrete({ pais: $pais.value, cep: $cep.value }, itensDoCarrinho());
      const marcas = destaquesFrete(opcoes);
      alvo.innerHTML = opcoes.map((o, i) => `
        <label class="escolha"><input type="radio" name="frete" value="${esc(o.id)}" ${i === 0 ? 'checked' : ''}>
          <span>${esc(o.nome)}${seloFrete(marcas, o)}<small>${esc(prazoTexto(o))}</small></span><span class="valor">${o.gratis ? '<b class="gratis">Grátis</b>' : dinheiro(o.preco, o.moeda)}</span></label>`).join('')
        + (opcoes.some((o) => o.demonstracao) ? '<p class="nota">Valores de demonstração.</p>' : '');
      const escolher = () => {
        estado.freteCheckout = opcoes.find((o) => o.id === form.frete.value) || opcoes[0];
        // Na retirada não precisa de rua e número.
        const retirada = !!estado.freteCheckout?.retirada;
        form.querySelectorAll('.so-entrega').forEach((el) => {
          el.classList.toggle('oculto-retirada', retirada);
          el.querySelectorAll('input[name=endereco], input[name=numero]').forEach((i) => { i.required = !retirada; });
        });
        resumoCheckout();
      };
      alvo.querySelectorAll('input').forEach((r) => r.addEventListener('change', escolher));
      escolher();
    } catch (erro) {
      alvo.innerHTML = `<p class="erro">${esc(erro.message)}</p>`;
      estado.freteCheckout = null;
      resumoCheckout();
    }
  };

  const $cupom = document.getElementById('cupom');
  const aplicarCupom = async () => {
    const msg = document.getElementById('msg-cupom');
    const codigo = $cupom.value.trim().toUpperCase();
    estado.cupom = null;
    if (!codigo) { msg.textContent = ''; return resumoCheckout(); }
    // Os cupons são criados no app de gestão: quem confere é o servidor (a loja não conhece os códigos).
    if (moedaDoPais(estado.tabelaFrete, $pais.value) !== 'BRL') msg.textContent = 'Cupons valem só para compras com entrega no Brasil.';
    else if (MODO_DEMO) {
      const cupom = (estado.regras.cupons || []).find((c) => c.codigo === codigo);
      if (!cupom) msg.textContent = 'Cupom não encontrado. Confira as letras e os números.';
      else { estado.cupom = { codigo: cupom.codigo, ...normalizarCupom(cupom) }; msg.textContent = mensagemCupom(estado.cupom); }
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.elements.email.value.trim())) {
      msg.textContent = 'Digite seu e-mail no passo 1 para usar o cupom.';
    } else {
      msg.textContent = 'Conferindo o cupom…';
      let r;
      try { r = await chamarApi('/api/cupom', { codigo, email: form.elements.email.value }); } catch (erro) { msg.textContent = erro.message; return resumoCheckout(); }
      if ($cupom.value.trim().toUpperCase() !== codigo) return undefined; // o cliente trocou o cupom enquanto conferia
      estado.cupom = { codigo: r.codigo, ...normalizarCupom(r) };
      msg.textContent = mensagemCupom(estado.cupom);
    }
    return resumoCheckout();
  };
  // Trocou o e-mail com cupom aplicado: confere de novo para o e-mail novo.
  form.elements.email.addEventListener('change', () => { if ($cupom.value.trim()) aplicarCupom(); });
  document.getElementById('aplicar-cupom').addEventListener('click', aplicarCupom);
  $cupom.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); aplicarCupom(); } });
  $pais.addEventListener('change', () => { if ($cupom.value) aplicarCupom(); });
  try { $cupom.value = localStorage.getItem('paranoia-cupom') || ''; } catch { /* modo privado */ }

  // Rascunho na aba: se a página recarregar, o que já foi digitado volta (o CPF não é guardado).
  const CHAVE_RASCUNHO = 'paranoia-rascunho-checkout';
  try {
    const salvo = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO) || '{}');
    for (const [k, v] of Object.entries(salvo)) if (form.elements[k] && form.elements[k].type !== 'radio' && !form.elements[k].value) form.elements[k].value = v;
  } catch { /* sem sessionStorage */ }
  form.addEventListener('input', () => {
    const dados = {};
    for (const k of ['nome', 'email', 'telefone', 'pais', 'cep', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado']) if (form.elements[k]) dados[k] = form.elements[k].value;
    try { sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(dados)); } catch { /* sem espaço */ }
  });

  if (temEuropaNoCarrinho()) $pais.value = 'PT';
  $pais.addEventListener('change', atualizarPais);
  $cep.addEventListener('change', async () => {
    if ($pais.value === 'BR') await preencherEndereco($cep.value);
    atualizarFrete();
  });
  $cep.addEventListener('input', () => { if ($pais.value === 'BR' && limparCep($cep.value).length === 8) $cep.dispatchEvent(new Event('change')); });
  // CEP digitado na página do produto já vem preenchido.
  if (!$cep.value && estado.cepProduto && $pais.value === 'BR') { $cep.value = estado.cepProduto; $cep.dispatchEvent(new Event('input')); }

  const travar = (sim) => {
    form.querySelectorAll('fieldset').forEach((f) => { f.disabled = sim; });
    document.getElementById('pagar').hidden = sim;
    document.getElementById('nota-pagamento').hidden = sim;
    document.getElementById('alterar-pedido').hidden = !sim;
    if (!sim) { const area = document.getElementById('area-pagamento'); area.hidden = true; area.innerHTML = ''; }
  };
  document.getElementById('alterar-pedido').addEventListener('click', () => travar(false));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const erroEl = document.getElementById('erro-checkout');
    erroEl.hidden = true;
    const dados = Object.fromEntries(new FormData(form));
    try { localStorage.setItem(CHAVE_ENDERECO, JSON.stringify(Object.fromEntries(['pais', ...CAMPOS_SALVOS].map((k) => [k, dados[k] || ''])))); } catch { /* modo privado */ }
    // Tira vírgulas e espaços sobrando do endereço preenchido pelo CEP ("Rua X, ").
    if (dados.endereco) dados.endereco = dados.endereco.replace(/[\s,]+$/, '').replace(/,\s*,/g, ',').trim();
    let problema = '';
    if (estado.freteCheckout?.retirada) {
      dados.endereco = 'Retirada em Ponte Nova (combinar pelo WhatsApp)';
      dados.cidade = dados.cidade || 'Ponte Nova';
      dados.numero = 's/n';
    } else if (dados.pais === 'BR') {
      // No Brasil, número, complemento e bairro vêm em campos separados e viram uma linha só: "Rua X, 100 - apto 2, Centro".
      const numero = String(dados.numero || '').trim();
      if (dados.endereco && !numero) problema = 'Falta o número do endereço. Se não tiver número, escreva "s/n".';
      const complemento = String(dados.complemento || '').trim();
      const bairro = String(dados.bairro || '').trim();
      if (dados.endereco && numero) dados.endereco = `${dados.endereco}, ${numero}${complemento ? ` - ${complemento}` : ''}${bairro ? `, ${bairro}` : ''}`;
    }
    delete dados.numero; delete dados.complemento; delete dados.bairro;
    problema = problema || validarFormulario(dados);
    if (problema) { erroEl.textContent = problema; erroEl.hidden = false; return; }
    const botao = document.getElementById('pagar');
    botao.disabled = true;
    botao.textContent = 'Preparando pagamento…';
    try {
      const corpo = { itens: itensDoCarrinho(), freteId: estado.freteCheckout.id, cliente: dados, pagamento: dados.pagamento, cupom: estado.cupom?.codigo || null, brinde: estado.brinde, interno: true };
      registrar('checkout', '/checkout');
      const pedido = MODO_DEMO ? pedidoDemonstracao(dados) : await chamarApi('/api/checkout', corpo);
      travar(true);
      await abrirPagamento(document.getElementById('area-pagamento'), {
        api: API, demo: MODO_DEMO || !!pedido.demonstracao, forma: dados.pagamento, pedido, cliente: dados, chamarApi, parcelasSemJuros: parcelas(),
        aoPagar: (numero, pendente) => {
          window.Sons?.toca('pedido');
          sessionStorage.setItem('paranoia-ultimo-pedido', JSON.stringify(pedido));
          location.hash = `#/obrigado?pedido=${encodeURIComponent(numero)}${pendente ? '&pendente=1' : ''}${MODO_DEMO || pedido.demonstracao ? '&demo=1' : ''}`;
        },
      });
    } catch (erro) {
      erroEl.textContent = erro.message;
      erroEl.hidden = false;
    } finally {
      botao.disabled = false;
      botao.textContent = 'Continuar para o pagamento';
    }
  });

  // Endereço da última compra neste aparelho: volta preenchido. Digitar outro CEP busca o endereço novo.
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_ENDERECO) || 'null');
    if (salvo && [...$pais.options].some((o) => o.value === salvo.pais)) {
      $pais.value = salvo.pais;
      CAMPOS_SALVOS.forEach((k) => { const el = form.elements[k]; if (el && salvo[k] && !el.value) { el.value = salvo[k]; el.dataset.auto = salvo[k]; } });
      ultimoCepBuscado = String(salvo.cep || '').replace(/\D/g, '');
    }
  } catch { /* modo privado */ }
  atualizarPais();
  if ($cupom.value) aplicarCupom();
}

// "Avise quando voltar": aparece quando a combinação escolhida está esgotada.
const CONSENTIMENTO_ESTOQUE = 'Aceito receber um e-mail da PARANOIA quando esta peça voltar ao estoque.';
function desenharAvisoEstoque(p, v) {
  const alvo = document.getElementById('aviso-estoque');
  if (!alvo) return;
  const tudoEsgotado = !p.variantes.some((x) => aVenda(p, x));
  const esgotado = tudoEsgotado || (v && !aVenda(p, v));
  const breve = !!p.em_breve;
  document.getElementById('comprar').disabled = !!esgotado;
  document.getElementById('comprar').textContent = breve ? 'Em breve' : esgotado ? 'Esgotado' : 'Adicionar ao carrinho';
  const barra = document.getElementById('comprar-barra');
  if (barra) { barra.disabled = !!esgotado; barra.textContent = breve ? 'Em breve' : esgotado ? 'Esgotado' : 'Comprar'; }
  // Em breve: o aviso aparece mesmo antes de escolher tamanho e cor (vale a primeira opção).
  if (breve && !v) v = p.variantes.find((x) => x.disponivel) || p.variantes[0];
  if (!esgotado || !v) { alvo.innerHTML = ''; return; }
  if (alvo.dataset.variante === v.id && alvo.innerHTML) return;
  alvo.dataset.variante = v.id;
  const oQue = breve ? 'esta peça' : esc(bonito(v.valores.join(', ')));
  alvo.innerHTML = `
    <form class="aviso-estoque" novalidate>
      <p>${breve ? '<strong>Chega em breve.</strong> Deixe seu e-mail e avisamos no lançamento.' : `<strong>${esc(bonito(v.valores.join(', ')))} esgotou.</strong> Deixe seu e-mail e avisamos quando voltar.`}</p>
      <label><span class="sr">E-mail</span><input class="campo" type="email" name="email" placeholder="seu@email.com" autocomplete="email" required value="${esc(contaSalva()?.email || '')}"></label>
      <label class="aceite"><input type="checkbox" name="aceite"> <span>${breve ? 'Aceito receber um e-mail da PARANOIA quando esta peça for lançada.' : CONSENTIMENTO_ESTOQUE}</span></label>
      <p class="erro" hidden></p>
      <button class="botao">Me avise</button>
    </form>`;
  const form = alvo.querySelector('form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const erro = form.querySelector('.erro');
    erro.hidden = true;
    const email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { erro.textContent = 'Digite um e-mail válido.'; erro.hidden = false; return; }
    if (!form.aceite.checked) { erro.textContent = 'Marque a caixa para receber o aviso.'; erro.hidden = false; return; }
    const botao = form.querySelector('button');
    botao.disabled = true;
    try {
      if (!MODO_DEMO) await chamarApi('/api/aviso-estoque', { email, produto: p.id, variante: v.id, consentimento: true });
      alvo.innerHTML = `<p class="aviso-estoque ok">Pronto. Quando ${oQue} ${breve ? 'chegar' : 'voltar'}, mandamos um e-mail para ${esc(email)}.</p>`;
    } catch (e) {
      erro.textContent = e.message; erro.hidden = false; botao.disabled = false;
    }
  });
}

// CPF: 11 dígitos com os dois dígitos verificadores certos.
function cpfValido(v) {
  const c = String(v || '').replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
function validarFormulario(d) {
  if (!d.nome || d.nome.trim().length < 3) return 'Informe seu nome completo.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || '')) return 'Confira seu e-mail.';
  if (d.pais === 'BR' && limparCep(d.cep).length !== 8) return 'Confira o CEP.';
  if (!d.endereco || !d.cidade) return 'Preencha o endereço de entrega.';
  if (d.pais === 'BR' && !estado.freteCheckout?.retirada && !/\d|s\/?n\b|sem n[uú]mero/i.test(d.endereco)) return 'Falta o número no endereço. Se não tiver número, escreva "s/n".';
  if (temEuropaNoCarrinho() && !PAISES_EUROPA.includes(d.pais)) return 'A Europe Collection só é entregue em Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido. Tire essa peça do carrinho ou escolha um desses países.';
  if (!estado.freteCheckout) return 'Escolha uma opção de frete.';
  if (d.pais === 'BR' && !cpfValido(d.documento)) return 'Informe um CPF válido.';
  return '';
}

// "Cupom X aplicado: cada camiseta sai a R$ 79,90." — diz em quais peças ele vale.
const UMA_PECA = { camiseta: 'camiseta', 'manga-longa': 'manga longa', moletom: 'moletom', acessorio: 'acessório' };
function mensagemCupom(c) {
  const juntar = (lista, e) => (lista.length > 1 ? `${lista.slice(0, -1).join(', ')} ${e} ${lista.at(-1)}` : lista[0]);
  const todas = c.categorias.length === CATEGORIAS_CUPOM.length;
  const plural = Object.fromEntries(CATEGORIAS_CUPOM);
  const quanto = c.tipo === 'preco_peca'
    ? `cada ${todas ? 'peça' : juntar(c.categorias.map((id) => UMA_PECA[id]), 'ou')} sai a ${brl(c.precoPeca)}`
    : `${String(c.percentual).replace('.', ',')}% de desconto${todas ? '' : ` em ${juntar(c.categorias.map((id) => plural[id].toLowerCase()), 'e')}`}`;
  return `Cupom ${c.codigo} aplicado: ${quanto}. Ele não soma com o desconto por quantidade.`;
}

function pedidoDemonstracao(dados) {
  const moeda = moedaDoPais(estado.tabelaFrete, dados.pais);
  const conta = calcularCarrinho(estado.regras, itensComProduto(itensDoCarrinho()), { moeda, pix: dados.pagamento === 'pix', cupom: moeda === 'BRL' ? estado.cupom : null, brinde: estado.brinde });
  return { numero: `DEMO-${Date.now().toString(36).toUpperCase()}`, demonstracao: true, moeda, total: Math.round((conta.totalProdutos + (estado.freteCheckout?.preco || 0)) * 100) / 100 };
}

function resumoCheckout() {
  const el = document.getElementById('resumo-checkout');
  if (!el) return;
  const pais = document.getElementById('pais')?.value || 'BR';
  const moeda = moedaDoPais(estado.tabelaFrete, pais);
  const pix = document.querySelector('[name=pagamento]:checked')?.value === 'pix';
  const cupom = moeda === 'BRL' ? estado.cupom : null;
  let conta;
  try {
    conta = calcularCarrinho(estado.regras, itensComProduto(itensDoCarrinho()), { moeda, pix, cupom, brinde: estado.brinde });
  } catch (erro) {
    el.innerHTML = `<h2>Seu pedido</h2><p class="erro">${esc(erro.message)}</p>`;
    return;
  }
  const frete = estado.freteCheckout?.preco;
  const valorPix = document.getElementById('valor-pix');
  if (valorPix) valorPix.textContent = brl(calcularCarrinho(estado.regras, itensComProduto(itensDoCarrinho()), { pix: true, cupom, brinde: estado.brinde }).totalProdutos + (pais === 'BR' ? frete || 0 : 0));
  el.innerHTML = `
    <h2>Seu pedido</h2>
    ${conta.linhas.map((l) => `<div class="mini-item"><span>${l.qtd}× ${esc(l.nome)}${l.detalhe ? ` (${esc(bonito(l.detalhe))})` : ''}${l.precoBrinde != null ? '<small class="selo-brinde">Brinde</small>' : ''}</span><span>${dinheiro(l.preco * l.qtd, moeda)}</span></div>`).join('')}
    <div class="resumo">
      <div><span>Subtotal</span><span>${dinheiro(conta.subtotal, moeda)}</span></div>
      ${conta.descontoBrinde ? `<div class="desconto"><span>Brinde com camiseta</span><span>−${brl(conta.descontoBrinde)}</span></div>` : ''}
      ${conta.descontoQuantidade ? `<div class="desconto"><span>${conta.percentualQuantidade}% off por quantidade</span><span>−${dinheiro(conta.descontoQuantidade, moeda)}</span></div>` : ''}
      ${conta.descontoCupom ? `<div class="desconto"><span>Cupom ${esc(estado.cupom.codigo)} (${esc(textoCupom(estado.cupom))})</span><span>−${brl(conta.descontoCupom)}</span></div>` : ''}
      ${conta.cupomSemPecas ? `<p class="nota">O cupom ${esc(estado.cupom.codigo)} não vale para as peças deste carrinho.</p>` : ''}
      ${conta.cupomIgnorado ? '<p class="nota">O desconto por quantidade é maior que o do cupom, então ele foi usado no lugar.</p>' : ''}
      ${conta.descontoPix ? `<div class="desconto"><span>${pctPix()}% off no Pix</span><span>−${brl(conta.descontoPix)}</span></div>` : ''}
      <div><span>Frete</span><span>${frete == null ? '—' : frete === 0 ? 'grátis' : dinheiro(frete, moeda)}</span></div>
      <div class="total"><span>Total</span><span>${dinheiro(conta.totalProdutos + (frete || 0), moeda)}</span></div>
    </div>
    ${bandeiras(pais !== 'BR' ? BANDEIRAS_EXTERIOR : BANDEIRAS_BR)}
    <a class="nota" href="${linkZap('Oi! Tenho uma dúvida sobre meu pedido.')}" target="_blank" rel="noopener">Alguma dúvida? Chama no WhatsApp</a>`;
}

// Faixas oficiais de CEP por estado: se as buscas de endereço falharem, ao menos o estado sai certo.
const FAIXAS_UF = [[1000, 19999, 'SP'], [20000, 28999, 'RJ'], [29000, 29999, 'ES'], [30000, 39999, 'MG'], [40000, 48999, 'BA'], [49000, 49999, 'SE'], [50000, 56999, 'PE'], [57000, 57999, 'AL'], [58000, 58999, 'PB'], [59000, 59999, 'RN'], [60000, 63999, 'CE'], [64000, 64999, 'PI'], [65000, 65999, 'MA'], [66000, 68899, 'PA'], [68900, 68999, 'AP'], [69000, 69299, 'AM'], [69300, 69399, 'RR'], [69400, 69899, 'AM'], [69900, 69999, 'AC'], [70000, 72799, 'DF'], [72800, 72999, 'GO'], [73000, 73699, 'DF'], [73700, 76799, 'GO'], [76800, 76999, 'RO'], [77000, 77999, 'TO'], [78000, 78899, 'MT'], [79000, 79999, 'MS'], [80000, 87999, 'PR'], [88000, 89999, 'SC'], [90000, 99999, 'RS']];
const ufDoCep = (limpo) => { const n = Number(limpo.slice(0, 5)); return FAIXAS_UF.find(([a, b]) => n >= a && n <= b)?.[2] || ''; };

async function buscarCep(limpo) {
  const comPrazo = (url) => fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined }).then((r) => (r.ok ? r.json() : null));
  const fontes = [
    async () => { const d = await comPrazo(`https://viacep.com.br/ws/${limpo}/json/`); return d && !d.erro ? { rua: d.logradouro, bairro: d.bairro, cidade: d.localidade, uf: d.uf } : null; },
    async () => { const d = await comPrazo(`https://brasilapi.com.br/api/cep/v1/${limpo}`); return d && d.city ? { rua: d.street, bairro: d.neighborhood, cidade: d.city, uf: d.state } : null; },
    async () => { const d = await comPrazo(`https://opencep.com/v1/${limpo}`); return d && d.localidade ? { rua: d.logradouro, bairro: d.bairro, cidade: d.localidade, uf: d.uf } : null; },
  ];
  for (const fonte of fontes) {
    try { const r = await fonte(); if (r) return r; } catch { /* tenta a próxima */ }
  }
  return null;
}

let ultimoCepBuscado = '';
async function preencherEndereco(cep) {
  const limpo = limparCep(cep);
  if (limpo.length !== 8 || limpo === ultimoCepBuscado) return;
  ultimoCepBuscado = limpo;
  const msg = document.getElementById('msg-cep');
  const end = document.getElementById('endereco');
  const bairro = document.getElementById('bairro');
  const numero = document.getElementById('numero');
  const cidade = document.getElementById('cidade');
  const uf = document.getElementById('uf');
  if (msg) msg.textContent = 'Buscando endereço…';
  const d = await buscarCep(limpo);
  if (limparCep(document.getElementById('cep')?.value || '') !== limpo) return; // o cliente já trocou o CEP
  if (d) {
    const rua = d.rua || '';
    // Só troca rua e bairro se estiverem vazios ou se ainda forem o que o CEP preencheu antes (não apaga o que o cliente digitou à mão).
    const podeTrocar = (campo) => !campo.value.trim() || campo.value === campo.dataset.auto;
    // Número e complemento que vieram do endereço salvo não valem para o CEP novo.
    ['numero', 'complemento'].forEach((id) => { const c = document.getElementById(id); if (c?.dataset.auto && c.value === c.dataset.auto) { c.value = ''; delete c.dataset.auto; } });
    if (rua && podeTrocar(end)) { end.value = rua; end.dataset.auto = rua; }
    if (d.bairro && bairro && podeTrocar(bairro)) { bairro.value = d.bairro; bairro.dataset.auto = d.bairro; }
    cidade.value = d.cidade || '';
    uf.value = d.uf || '';
    if (msg) msg.textContent = rua ? 'Endereço preenchido. Falta só o número.' : 'Cidade preenchida. Digite a rua, o número e o bairro.';
    if (rua && numero && !numero.value) numero.focus(); else if (!rua) end.focus();
  } else {
    uf.value = ufDoCep(limpo) || uf.value;
    if (msg) msg.textContent = MODO_DEMO
      ? 'Nesta prévia a busca de endereço fica bloqueada. No site publicado ela preenche rua, bairro e cidade sozinha.'
      : 'Não achamos esse CEP. Confira os números ou digite o endereço.';
  }
  end.dispatchEvent(new Event('input', { bubbles: true }));
}

async function paginaObrigado() {
  document.title = 'Pedido recebido | PARANOIA';
  const p = parametrosDaUrl();
  const numero = p.get('pedido') || '';
  const demo = p.get('demo');
  if (!demo && numero && !sessionStorage.getItem(`paranoia-contado-${numero}`)) {
    sessionStorage.setItem(`paranoia-contado-${numero}`, '1');
    registrar('compra', '/obrigado');
  }
  const pendente = p.get('pendente') || ['pending', 'in_process'].includes(p.get('collection_status') || p.get('status'));
  let mensagem = pendente
    ? 'Recebemos seu pedido. Assim que o pagamento for confirmado (boleto pode levar até 3 dias úteis), você recebe um e-mail.'
    : 'Pagamento recebido. Você vai receber um e-mail com a confirmação e, depois, o código de rastreio.';
  if (p.get('paypal') && p.get('token') && !MODO_DEMO) {
    try {
      const r = await chamarApi('/api/paypal/capturar', { ordem: p.get('token') });
      if (r.status !== 'pago') mensagem = 'Recebemos seu pedido e estamos confirmando o pagamento com o PayPal.';
    } catch { mensagem = 'Recebemos seu pedido. Se algo der errado com o pagamento, entramos em contato por e-mail.'; }
  }
  estado.carrinho = [];
  salvarCarrinho();
  try { sessionStorage.removeItem('paranoia-rascunho-checkout'); } catch { /* sem sessionStorage */ }
  $conteudo.innerHTML = `
    <section class="pagina texto-pagina">
      ${demo ? '<span class="selo-demo">Modo demonstração: nada foi cobrado</span>' : ''}
      <h1>Valeu.</h1>
      <p>${esc(mensagem)}</p>
      ${numero ? `<p class="nota">Número do pedido: ${esc(numero)}</p>` : ''}
      <p class="nota">Crie uma conta (ou entre) com o mesmo e-mail para acompanhar este pedido: <a href="#/conta">Minha conta</a>.</p>
      <p><a class="botao curto" href="#/">Voltar para a loja</a></p>
    </section>`;
}

function paginaTexto(titulo, html) {
  document.title = `${titulo} | PARANOIA`;
  $conteudo.innerHTML = `<section class="pagina texto-pagina"><h1>${titulo}</h1>${html}</section>`;
}

function paginaNaoEncontrada() {
  paginaTexto('Não achamos', '<p>Essa página não existe.</p><p><a class="botao curto" href="#/">Voltar para a loja</a></p>');
}

async function paginaAdmin() {
  document.title = 'Pedidos | PARANOIA';
  $conteudo.innerHTML = `
    <section class="pagina">
      <h1>Pedidos</h1>
      <form id="form-admin" class="frete" style="max-width:420px">
        <input class="campo" type="password" id="senha" placeholder="Senha da loja" autocomplete="current-password">
        <button class="botao" style="margin-top:8px">Entrar</button>
      </form>
      <div id="lista-pedidos"></div>
    </section>`;
  document.getElementById('form-admin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alvo = document.getElementById('lista-pedidos');
    if (MODO_DEMO) { alvo.innerHTML = '<p class="nota">A lista de pedidos aparece quando o servidor da loja estiver no ar.</p>'; return; }
    const r = await fetch(`${API}/api/admin/pedidos`, { headers: { Authorization: `Bearer ${document.getElementById('senha').value}` } });
    const d = await r.json();
    if (!r.ok) { alvo.innerHTML = `<p class="erro">${esc(d.erro)}</p>`; return; }
    alvo.innerHTML = d.pedidos.length ? d.pedidos.map((p) => `
      <div class="carrinho-linha" style="grid-template-columns:1fr auto">
        <div><h3>${esc(p.numero)} · ${esc(p.status)}</h3>
          <p>${esc(new Date(p.criadoEm).toLocaleString('pt-BR'))} · ${esc(p.cliente.nome)} · ${esc(p.cliente.email)} · ${esc(p.cliente.telefone)}</p>
          <p>${p.itens.map((i) => `${i.qtd}× ${esc(i.nome)}`).join(' · ')}</p>
          <p>${esc(p.cliente.endereco)}, ${esc(p.cliente.cidade)} ${esc(p.cliente.estado)} · ${esc(p.cliente.cep)} · ${esc(p.cliente.pais)} · CPF ${esc(p.cliente.documento)}</p>
          <p>Frete: ${esc(p.frete.nome)} · Pagamento: ${esc(p.pagamento)}${p.descontos ? ` · descontos ${dinheiro(p.descontos, p.moeda)}` : ''}</p></div>
        <strong>${dinheiro(p.total, p.moeda)}</strong>
      </div>`).join('') : '<p class="vazio">Nenhum pedido ainda.</p>';
  });
}

const SOBRE = `
  <p>PARANOIA é uma marca independente de camisetas com estampas autorais. <!-- SUPOSIÇÃO: texto provisório, troque pelo texto real --></p>
  <p>Fale com a gente pelo WhatsApp <a href="https://wa.me/5531998717209" rel="noopener">(31) 99871-7209</a>.</p>`;

const TROCAS = `
  <p><strong>Envio.</strong> Cada peça é produzida em até 5 dias úteis depois da confirmação do pagamento e então vai para a transportadora que você escolheu. A data de entrega aparece no checkout, antes de você pagar, já contando a produção. Você recebe o código de rastreio por e-mail.</p>
  <p><strong>Europe Collection.</strong> Produzida e enviada pela Printful de dentro da Europa, para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.</p>
  <p><strong>Retirada.</strong> Em Minas Gerais você pode retirar grátis em Ponte Nova. A gente combina o horário pelo WhatsApp.</p>
  <p><strong>Trocas.</strong> Você tem 7 dias depois de receber para pedir troca ou devolução, como manda o Código de Defesa do Consumidor. A peça precisa estar sem uso e com etiqueta.</p>
  <p class="nota">Texto provisório: confira com a política atual da loja.</p>`;

// ---------- rotas ----------

// Páginas que ficam em inglês (com botão para o português): a Europe Collection, as peças dela,
// e carrinho, checkout e confirmação quando o carrinho tem peça de lá.
function paginaDaEuropa(caminho) {
  if (caminho === '/eu-collection') return true;
  if (caminho.startsWith('/p/')) return ehEuropa(produtoPorId(caminho.slice(3)));
  if (['/carrinho', '/checkout', '/obrigado'].includes(caminho)) return temEuropaNoCarrinho() || caminho === '/obrigado' && /"moeda":"EUR"/.test(sessionStorage.getItem('paranoia-ultimo-pedido') || '');
  return false;
}
quandoTrocarIdioma(() => rotear());
window.paranoiaSemTraducao = textosSemTraducao;

// O que vai para o contador de acessos: o caminho e, nas listas, a aba (?sub=) e a página (?pagina=),
// para o app dizer "Acessórios · Copos · página 2" em vez de repetir só "/c/acessorio".
function paginaParaContar(caminho) {
  if (!caminho.startsWith('/c/')) return caminho || '/';
  const p = parametrosDaUrl();
  const extra = new URLSearchParams();
  if (p.get('sub')) extra.set('sub', p.get('sub').slice(0, 40));
  if (Number(p.get('pagina')) > 1) extra.set('pagina', String(Number(p.get('pagina'))));
  return extra.toString() ? `${caminho}?${extra}` : caminho;
}

// Altura da rolagem de cada lista (início e estilos), para voltar no mesmo lugar ao sair de uma peça.
const alturas = new Map();
// Rota aberta: o # manda; sem #, vale o endereço de verdade que o Google conhece (/p/<id>, /c/<estilo>).
function rotaAtual() {
  if (location.hash) return location.hash;
  return /^\/(p|c)\/[^/]+\/?$/.test(location.pathname) ? `#${location.pathname.replace(/\/+$/, '')}` : '';
}
let rotaAnterior = rotaAtual();
// Título, descrição e endereço principal (canonical) da página aberta, iguais aos que o servidor manda ao Google.
const SITE = 'https://suaparanoia.com.br';
function marcarSeo(titulo, descricao, endereco) {
  document.title = titulo;
  const meta = (seletor, criar) => document.head.querySelector(seletor) || document.head.appendChild(criar());
  if (descricao) meta('meta[name=description]', () => Object.assign(document.createElement('meta'), { name: 'description' })).content = descricao;
  const link = meta('link[rel=canonical]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }));
  link.href = `${SITE}${endereco}`;
}
const resumoSeo = (t) => { const s = String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s+/g, ' ').trim(); return s.length > 158 ? `${s.slice(0, 157).replace(/\s+\S*$/, '')}…` : s; };
function rotear() {
  pararHero();
  const deOnde = rotaAnterior;
  rotaAnterior = rotaAtual();
  if (!/^#\/p\//.test(deOnde)) alturas.set(deOnde || '#/', window.scrollY);
  // Guarda a página aberta: se a página recarregar sem o endereço (#), a pessoa volta para onde estava.
  try { if (location.hash && location.hash !== '#/') sessionStorage.setItem('paranoia-rota', location.hash); else sessionStorage.removeItem('paranoia-rota'); } catch { /* sem sessionStorage */ }
  const [caminho] = rotaAnterior.replace(/^#/, '').split('?');
  if (caminho === 'colecao') return; // âncora da página inicial
  window.scrollTo({ top: 0, behavior: 'instant' });
  document.getElementById('aviso').classList.remove('visivel');
  document.title = 'PARANOIA: bad days, todos os dias';
  if (!caminho || caminho === '/') marcarSeo('PARANOIA: camisetas oversized com estampas autorais', '', '/');
  else if (caminho.startsWith('/c/')) marcarSeo(`${{ camiseta: 'Camisetas oversized e básicas', oversized: 'Camisetas oversized', moletom: 'Moletons', 'manga-longa': 'Manga longa', acessorio: 'Acessórios' }[caminho.slice(3)] || 'Loja'} | PARANOIA`, '', caminho);
  else if (!caminho.startsWith('/p/')) marcarSeo(document.title, '', '/');
  marcarOculta(caminho.startsWith('/p/') && ehEuropa(produtoPorId(caminho.slice(3))));
  document.body.dataset.pagina = !caminho || caminho === '/' ? 'inicio' : caminho.split('/')[1];
  if (caminho.startsWith('/c/')) paginaEstilo(caminho.slice(3));
  else if (!caminho || caminho === '/') paginaInicial();
  else if (caminho.startsWith('/p/')) paginaProduto(caminho.slice(3));
  else if (caminho === '/eu-collection') paginaEuropa();
  else if (caminho === '/carrinho') paginaCarrinho();
  else if (caminho === '/checkout') paginaCheckout();
  else if (caminho === '/obrigado') paginaObrigado();
  else if (caminho === '/sobre') paginaTexto('Sobre', SOBRE);
  else if (caminho === '/trocas') paginaTexto('Trocas e envio', TROCAS);
  else if (caminho === '/conta') paginaConta();
  else if (caminho === '/termos') paginaTexto('Termos de uso', TERMOS);
  else if (caminho === '/privacidade') {
    paginaTexto('Privacidade', PRIVACIDADE);
    document.getElementById('nao-contar').addEventListener('click', (e) => {
      try { localStorage.setItem(CHAVE_PRIVACIDADE, PEDIR_OK_DO_CONTADOR ? 'nao' : 'nao-pagina'); localStorage.removeItem('paranoia-visitante'); } catch { /* sem armazenamento */ }
      liberarContador(false);
      registrar.pagina = null;
      document.querySelector('.aviso-privacidade')?.remove?.();
      e.currentTarget.textContent = 'Pronto: suas visitas não são mais contadas';
      e.currentTarget.disabled = true;
    });
  }
  else if (caminho === '/admin') location.replace('painel/');
  else paginaNaoEncontrada();
  registrar('pagina', paginaParaContar(caminho));
  ligarEscolhaRapida($conteudo);
  revelarBoxes($conteudo);
  const altura = /^#\/p\//.test(deOnde) && alturas.get(rotaAnterior || '#/');
  if (altura) requestAnimationFrame(() => window.scrollTo({ top: altura, behavior: 'instant' }));
  avisoDoTeste(caminho);
  aplicarIdioma(paginaDaEuropa(caminho));
  // Menu: marca onde a pessoa está.
  document.querySelectorAll('#gaveta a, .topo-menu a').forEach((l) => {
    const alvo = l.getAttribute('href') || '';
    const aqui = alvo === `#${caminho || '/'}` || (alvo === '#/' && !caminho);
    if (aqui) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current');
  });
}

// Prévia de teste: carrinho funciona aqui, mas finalizar, entrar e salvar dados só na loja oficial.
function avisoDoTeste(caminho) {
  if (!['/carrinho', '/checkout', '/conta', '/obrigado'].includes(caminho)) return;
  $conteudo.insertAdjacentHTML('afterbegin', `<div class="aviso-teste"><strong>Isto é só a prévia de teste.</strong> Aqui não dá para pagar, entrar na conta nem salvar pedidos. Para comprar de verdade, use a <a href="https://suaparanoia.com.br/${caminho === '/conta' ? '#/conta' : ''}">loja oficial</a>.</div>`);
}

// Menu sanduíche: abre por cima da página e fecha no X, no fundo escuro, no Esc ou ao escolher um item.
function ligarMenu() {
  const botao = document.getElementById('menu-botao');
  const gaveta = document.getElementById('gaveta');
  const fundo = document.getElementById('gaveta-fundo');
  const abrir = (sim) => {
    gaveta.hidden = !sim; fundo.hidden = !sim;
    botao.setAttribute('aria-expanded', String(sim));
    document.body.classList.toggle('menu-aberto', sim);
    if (sim) gaveta.querySelector('a').focus(); else if (document.activeElement && gaveta.contains(document.activeElement)) botao.focus();
  };
  botao.addEventListener('click', () => abrir(gaveta.hidden));
  fundo.addEventListener('click', () => abrir(false));
  document.getElementById('gaveta-fechar').addEventListener('click', () => abrir(false));
  gaveta.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => abrir(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !gaveta.hidden) abrir(false); });
  window.addEventListener('hashchange', () => { if (!gaveta.hidden) abrir(false); }); // ex.: botão voltar do celular
}

function mascaraCep(input) {
  input.addEventListener('input', () => {
    if (document.getElementById('pais') && document.getElementById('pais').value !== 'BR') return;
    const n = limparCep(input.value).slice(0, 8);
    input.value = n.length > 5 ? `${n.slice(0, 5)}-${n.slice(5)}` : n;
  });
}

// ---------- conta do cliente ----------

const CHAVE_CONTA = 'paranoia-conta';
function contaSalva() {
  try { return JSON.parse(localStorage.getItem(CHAVE_CONTA)) || null; } catch { return null; }
}
function mostrarConta() {
  const conta = contaSalva();
  const link = document.getElementById('topo-conta');
  if (link) link.textContent = conta ? conta.nome.split(' ')[0] : 'Entrar';
  const naGaveta = document.getElementById('gaveta-conta');
  if (naGaveta) naGaveta.textContent = conta ? 'Minha conta' : 'Entrar';
}

// Ao entrar, manda o número desta visita (e o fixo, se a pessoa aceitou o contador)
// para o histórico de visitas aparecer com o nome dela no app de gestão.
function idsDoContador() {
  const escolha = escolhaDoContador();
  if (escolha === 'nao') return {};
  const v = escolha === 'sim' ? localStorage.getItem('paranoia-visitante') || '' : '';
  return { v, s: sessionStorage.getItem('paranoia-visita') || '' };
}

async function paginaConta() {
  document.title = 'Minha conta | PARANOIA';
  const conta = contaSalva();
  if (MODO_DEMO) {
    $conteudo.innerHTML = '<section class="pagina texto-pagina"><h1>Minha conta</h1><p>As contas funcionam quando o servidor da loja estiver no ar.</p></section>';
    return;
  }
  if (!conta) return formularioConta('entrar');
  $conteudo.innerHTML = '<section class="pagina"><h1>Minha conta</h1><p class="nota">Carregando seus pedidos…</p></section>';
  const r = await fetch(`${API}/api/conta`, { headers: { Authorization: `Bearer ${conta.token}` } });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401) { localStorage.removeItem(CHAVE_CONTA); mostrarConta(); return formularioConta('entrar', `Entre de novo na sua conta.${sessionStorage.getItem('paranoia-google-ok') ? ' (O Google e o servidor aceitaram o login, mas a conta não abriu: erro 401 ao carregar.)' : ''}`); }
  if (!r.ok) { $conteudo.innerHTML = `<section class="pagina"><h1>Minha conta</h1><p class="erro">${esc(dados.erro || 'Não deu para carregar. Tente de novo.')}</p></section>`; return; }
  const status = { 'aguardando pagamento': 'Aguardando pagamento', pago: 'Pago', 'em produção': 'Em produção', embalado: 'Embalado', enviado: 'Enviado', entregue: 'Entregue', cancelado: 'Cancelado', devolvido: 'Devolvido', 'demonstração (sem cobrança)': 'Teste (sem cobrança)' };
  $conteudo.innerHTML = `
    <section class="pagina conta">
      <h1>Olá, ${esc(dados.nome.split(' ')[0])}</h1>
      <p class="nota">${esc(dados.email)} · <button type="button" class="link-botao" id="sair-conta">Sair</button></p>
      <h2 class="conta-titulo">Meus pedidos</h2>
      ${dados.pedidos.length ? dados.pedidos.map((p) => `
        <article class="conta-pedido">
          <div class="conta-pedido-topo"><strong>${esc(p.numero)}</strong><span class="conta-status">${esc(status[p.status] || p.status)}</span></div>
          <p class="nota">${new Date(p.criadoEm).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })} · ${dinheiro(p.total, p.moeda)}</p>
          <p>${p.itens.map((i) => `${i.qtd}× ${esc(bonito(i.nome))}`).join('<br>')}</p>
          ${p.rastreio ? `<p>Rastreio: <strong>${esc(p.rastreio)}</strong> · <a href="https://rastreamento.correios.com.br" target="_blank" rel="noopener">acompanhar nos Correios</a></p>` : ''}
          <p class="nota">Entrega: ${esc([p.entrega.endereco, p.entrega.cidade, p.entrega.estado, p.entrega.cep].filter(Boolean).join(', '))}</p>
          ${blocoTrocaDevolucao(p)}
        </article>`).join('') : '<p class="vazio">Nenhum pedido com este e-mail ainda.</p>'}
      <p class="nota">Aparecem aqui os pedidos feitos com o e-mail da sua conta. Dúvidas: <a href="${linkZap('Oi! Tenho uma dúvida sobre meu pedido.')}" rel="noopener">WhatsApp</a>.</p>
    </section>`;
  document.getElementById('sair-conta').addEventListener('click', () => { localStorage.removeItem(CHAVE_CONTA); mostrarConta(); paginaConta(); });
  ligarTrocaDevolucao(conta);
}

// Troca e devolução: dois botões em cada pedido pago, os dois pedem o motivo (obrigatório).
// Devolução fica desativada depois que o pedido é enviado. A loja recebe e-mail e WhatsApp.
const STATUS_POS_VENDA = ['pago', 'em produção', 'embalado', 'enviado', 'entregue'];
const NOME_SOLICITACAO = { troca: 'troca', devolucao: 'devolução' };
function blocoTrocaDevolucao(p) {
  if (!STATUS_POS_VENDA.includes(p.status) && !(p.solicitacoes || []).length) return '';
  const feitas = (p.solicitacoes || []).map((s) => `<p class="solicitacao-feita"><strong>Pedido de ${NOME_SOLICITACAO[s.tipo] || s.tipo} enviado</strong> em ${new Date(s.em).toLocaleDateString('pt-BR')}. A gente responde pelo seu e-mail ou WhatsApp.<br><span class="nota">Motivo: ${esc(s.motivo)}</span></p>`).join('');
  if (!STATUS_POS_VENDA.includes(p.status)) return `<div class="pos-venda">${feitas}</div>`;
  const jaFoi = (tipo) => (p.solicitacoes || []).some((s) => s.tipo === tipo);
  const enviado = ['enviado', 'entregue'].includes(p.status);
  const botao = (tipo, pode, rotulo) => jaFoi(tipo) ? '' : `<button type="button" class="botao-sec pos-venda-botao" data-solicitar="${tipo}" data-numero="${esc(p.numero)}" ${pode ? '' : 'disabled'}>${rotulo}</button>`;
  const botoes = botao('troca', p.podeTroca !== false, 'Troca') + botao('devolucao', p.podeDevolucao !== false && !enviado, 'Devolução');
  return `<div class="pos-venda">
    ${feitas}
    ${botoes ? `<div class="pos-venda-botoes">${botoes}</div>` : ''}
    ${enviado && !jaFoi('devolucao') ? '<p class="nota pos-venda-aviso">A devolução fica desativada depois que o pedido é enviado. Para trocar, use o botão Troca.</p>' : ''}
    <form class="pos-venda-form" data-numero="${esc(p.numero)}" hidden novalidate>
      <label><span class="pos-venda-titulo"></span>
        <textarea class="campo pos-venda-motivo" name="motivo" rows="4" maxlength="1000" required placeholder="Conte o que aconteceu (tamanho, defeito, cor…)"></textarea></label>
      <p class="erro" hidden></p>
      <div class="pos-venda-botoes"><button class="botao curto">Enviar pedido</button><button type="button" class="link-botao pos-venda-cancelar">Cancelar</button></div>
    </form>
  </div>`;
}

function ligarTrocaDevolucao(conta) {
  document.querySelectorAll('[data-solicitar]').forEach((b) => b.addEventListener('click', () => {
    const form = b.closest('.pos-venda').querySelector('.pos-venda-form');
    form.dataset.tipo = b.dataset.solicitar;
    form.querySelector('.pos-venda-titulo').textContent = `Motivo da ${NOME_SOLICITACAO[b.dataset.solicitar]} (obrigatório)`;
    form.querySelector('.erro').hidden = true;
    form.hidden = false;
    form.querySelector('textarea').focus();
  }));
  document.querySelectorAll('.pos-venda-motivo').forEach((t) => t.addEventListener('input', () => { t.closest('form').querySelector('.erro').hidden = true; }));
  document.querySelectorAll('.pos-venda-cancelar').forEach((b) => b.addEventListener('click', () => { b.closest('form').hidden = true; }));
  document.querySelectorAll('.pos-venda-form').forEach((form) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const erro = form.querySelector('.erro');
    const motivo = form.motivo.value.trim();
    if (motivo.length < 10) { erro.textContent = 'Conte o motivo (pelo menos 10 letras).'; erro.hidden = false; form.motivo.focus(); return; }
    const botao = form.querySelector('.botao');
    botao.disabled = true;
    try {
      const r = await fetch(`${API}/api/conta/solicitacao`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${conta.token}` },
        body: JSON.stringify({ numero: form.dataset.numero, tipo: form.dataset.tipo, motivo }),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dados.erro || 'Não deu para enviar. Tente de novo.');
      avisar(`Pedido de ${NOME_SOLICITACAO[form.dataset.tipo]} enviado.`);
      paginaConta();
    } catch (falha) {
      erro.textContent = falha.message;
      erro.hidden = false;
      botao.disabled = false;
    }
  }));
}

function formularioConta(modo, aviso = '') {
  const criar = modo === 'criar';
  $conteudo.innerHTML = `
    <section class="pagina conta">
      <h1>${criar ? 'Criar conta' : 'Entrar'}</h1>
      <p class="nota">${criar ? 'Com a conta você acompanha seus pedidos e o rastreio.' : 'Entre para ver seus pedidos e o rastreio.'}</p>
      <div id="entrar-google" class="entrar-google" hidden><div id="botao-google"></div><p class="nota" id="passos-google" hidden></p><p class="ou"><span>ou com e-mail</span></p></div>
      <form id="form-conta" class="conta-form" novalidate>
        ${criar ? '<label><span>Nome</span><input class="campo" name="nome" autocomplete="name" required></label>' : ''}
        <label><span>E-mail</span><input class="campo" name="email" type="email" autocomplete="email" required></label>
        <label><span>Senha${criar ? ' (pelo menos 8 caracteres)' : ''}</span><input class="campo" name="senha" type="password" autocomplete="${criar ? 'new-password' : 'current-password'}" required minlength="8"></label>
        <p class="erro" id="erro-conta" ${aviso ? '' : 'hidden'}>${esc(aviso)}</p>
        <button class="botao">${criar ? 'Criar conta' : 'Entrar'}</button>
      </form>
      <p>${criar ? 'Já tem conta? <a href="#/conta" id="trocar-modo">Entrar</a>' : 'Ainda não tem conta? <a href="#/conta" id="trocar-modo">Criar conta</a>'}</p>
      ${criar ? '' : `<p class="nota">Esqueceu a senha? <a href="${linkZap('Oi! Esqueci a senha da minha conta na loja.')}" rel="noopener">Fale com a gente no WhatsApp</a>.</p>`}
      <p class="nota">Use o mesmo e-mail das suas compras. Veja a <a href="#/privacidade">privacidade</a>.</p>
    </section>`;
  document.getElementById('trocar-modo').addEventListener('click', (e) => { e.preventDefault(); formularioConta(criar ? 'entrar' : 'criar'); });
  ligarBotaoGoogle(criar);
  document.getElementById('form-conta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = e.submitter;
    const erro = document.getElementById('erro-conta');
    botao.disabled = true;
    try {
      const dados = { ...Object.fromEntries(new FormData(e.target)), ...idsDoContador() };
      const r = await chamarApi(criar ? '/api/conta/criar' : '/api/conta/entrar', dados);
      localStorage.setItem(CHAVE_CONTA, JSON.stringify({ token: r.token, nome: r.nome, email: r.email }));
      mostrarConta();
      avisar(criar ? 'Conta criada.' : `Oi, ${r.nome.split(' ')[0]}!`);
      paginaConta();
    } catch (falha) {
      erro.textContent = falha.message;
      erro.hidden = false;
      botao.disabled = false;
    }
  });
}

// "Entrar com Google" (Google Identity Services). Só aparece quando o servidor tem GOOGLE_CLIENT_ID.
// O Google devolve um token assinado; o servidor confere e entra na conta do mesmo e-mail (ou cria).
let configPublica = null;
let googleIniciado = false; // o Google pede initialize() uma vez só por página
let aoEntrarComGoogle = () => {};
let clienteGoogle = null;
function carregarScript(src) {
  return new Promise((ok, falhou) => {
    if (document.querySelector(`script[src="${src}"]`)) return window.google?.accounts ? ok() : document.querySelector(`script[src="${src}"]`).addEventListener('load', ok);
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = ok; s.onerror = falhou;
    document.head.append(s);
  });
}
async function ligarBotaoGoogle(criar) {
  try {
    if (!configPublica) configPublica = await fetch(`${API}/api/config`).then((r) => (r.ok ? r.json() : {}));
    const clientId = configPublica.googleClientId;
    const caixa = document.getElementById('entrar-google');
    if (!clientId || !caixa) return;
    await carregarScript('https://accounts.google.com/gsi/client');
    if (!document.getElementById('botao-google')) return; // a pessoa já saiu da página
    // Passo a passo visível embaixo do botão (diagnóstico do login: mostra até onde chegou).
    const passo = (t) => { const el = document.getElementById('passos-google'); if (el) { el.hidden = false; el.textContent += `${el.textContent ? ' → ' : ''}${t}`; } };
    aoEntrarComGoogle = async ({ acesso }) => {
      const erro = document.getElementById('erro-conta');
      passo('o Google devolveu o login');
      try {
        const r = await chamarApi('/api/conta/google', { acesso, ...idsDoContador() });
        localStorage.setItem(CHAVE_CONTA, JSON.stringify({ token: r.token, nome: r.nome, email: r.email }));
        mostrarConta();
        passo('servidor ok');
        sessionStorage.setItem('paranoia-google-ok', '1');
        avisar(`Oi, ${r.nome.split(' ')[0]}!`);
        paginaConta();
      } catch (falha) {
        passo(`servidor recusou: ${falha.message}`);
        if (erro) { erro.textContent = falha.message; erro.hidden = false; } else avisar(falha.message);
      }
    };
    // Botão próprio que abre a janela do Google (sem o botão "Continuar como", que não respondia em alguns navegadores).
    if (!googleIniciado) clienteGoogle = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: (r) => (r.access_token ? aoEntrarComGoogle({ acesso: r.access_token }) : passo('o Google não devolveu o login')),
      error_callback: (e) => passo(e?.type === 'popup_closed' ? 'janela do Google fechada' : `o Google não abriu (${e?.type || 'erro'})`),
    });
    googleIniciado = true;
    document.getElementById('botao-google').innerHTML = `<button type="button" class="botao-google"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.5 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z"/></svg>${criar ? 'Criar conta com Google' : 'Entrar com Google'}</button>`;
    document.querySelector('.botao-google').addEventListener('click', () => { const el = document.getElementById('passos-google'); if (el) el.textContent = ''; clienteGoogle.requestAccessToken({ prompt: 'select_account' }); });
    caixa.hidden = false;
  } catch { /* sem Google: fica só o e-mail e senha */ }
}

function liberarContador(enviar) {
  if (enviar || MODO_DEMO || !navigator.sendBeacon) return;
  const s = sessionStorage.getItem('paranoia-visita');
  if (s) navigator.sendBeacon(`${API}/api/visita`, JSON.stringify({ t: 'esquecer', p: '/', s }));
}

function avisoDePrivacidade() {
  if (MODO_DEMO || !PEDIR_OK_DO_CONTADOR) return;
  try { if (localStorage.getItem(CHAVE_PRIVACIDADE)) return; } catch { return; }
  const aviso = document.createElement('div');
  aviso.className = 'aviso-privacidade';
  aviso.setAttribute('role', 'region');
  aviso.setAttribute('aria-label', 'Privacidade');
  aviso.innerHTML = `<p>A gente conta as visitas para melhorar a loja: só as páginas vistas e o tempo em cada uma, com um número anônimo. Sem nome, e-mail ou IP. <a href="#/privacidade">Saiba mais</a></p>
    <div><button type="button" class="botao curto" data-escolha="sim">Ok</button><button type="button" class="botao curto claro" data-escolha="nao">Não contar</button></div>`;
  document.body.append(aviso);
  aviso.querySelectorAll('[data-escolha]').forEach((b) => b.addEventListener('click', () => {
    try { localStorage.setItem(CHAVE_PRIVACIDADE, b.dataset.escolha); } catch { /* sem armazenamento */ }
    liberarContador(b.dataset.escolha === 'sim');
    aviso.parentNode?.removeChild(aviso);
  }));
}

const QUEM_SOMOS = 'PARANOIA, CNPJ 52.045.305/0001-13, Rua Farmacêutico Antônio Vieira Duarte Lanna, 12, apto 401, Guarapiranga, Ponte Nova, MG, CEP 35430-205. E-mail <a href="mailto:contato@suaparanoia.com.br">contato@suaparanoia.com.br</a>, WhatsApp <a href="https://wa.me/5531998717209" rel="noopener">(31) 99871-7209</a>';

const PRIVACIDADE = `
  <p>Esta política vale para o site suaparanoia.com.br. Quem cuida dos seus dados é a ${QUEM_SOMOS}.</p>
  <p><strong>Pedidos.</strong> Para entregar sua compra guardamos nome, e-mail, telefone, endereço e CPF. Esses dados são usados para o envio, a nota fiscal e o contato sobre o pedido, e são passados só para quem precisa deles: a transportadora (pelo Melhor Envio) e, nas peças da Europe Collection, a Printful, que produz e envia. O pagamento é feito no Mercado Pago ou no PayPal: a loja nunca vê o número do seu cartão.</p>
  <p><strong>E-mails.</strong> Mandamos e-mails sobre o seu pedido (confirmação, produção, envio, entrega). Novidades e cupons só para quem se inscreveu na lista, e dá para sair pelo link de cada e-mail.</p>
  <p><strong>Conta.</strong> Se você criar uma conta, guardamos seu nome, e-mail e um resumo protegido da sua senha (nunca a senha em si). Ao entrar, suas visitas na loja passam a aparecer com o seu nome para a equipe da PARANOIA, para entendermos o que você procura.</p>
  <p><strong>Entrar com Google.</strong> Se você escolher entrar com o Google, recebemos do Google só o seu nome e o seu e-mail, para criar ou abrir a sua conta. Não recebemos sua senha do Google nem acesso a outros dados ou serviços da sua conta Google, e não usamos esses dados para outra coisa.</p>
  <p><strong>Visitas.</strong> Contamos as páginas vistas e quanto tempo você fica em cada uma, para saber o que interessa mais. Seu navegador ganha um número sorteado (por exemplo, visitante 0012), guardado só nele, para sabermos quando alguém volta. Também guardamos a cidade e o país aproximados de onde a visita veio, que o nosso provedor (Cloudflare) informa. Não guardamos IP e não sabemos quem você é, a não ser que você entre na sua conta. As visitas ficam guardadas por 90 dias.</p>
  <p><strong>Lembrete de carrinho.</strong> Só se você marcar a caixinha no checkout: guardamos seu e-mail e as peças do carrinho por até 14 dias e mandamos um único lembrete se a compra não for concluída. Dá para cancelar pelo link do próprio e-mail ou desmarcando a caixinha.</p>
  <p><strong>Seus direitos (LGPD).</strong> Você pode pedir para ver, corrigir ou apagar seus dados, ou retirar um consentimento, pelo e-mail ou WhatsApp acima. Dados de pedidos ficam guardados pelo tempo que a lei fiscal exige.</p>
  <p><strong>Não quer ser contado?</strong> <button type="button" class="botao curto claro" id="nao-contar">Não contar minhas visitas</button></p>
  <p class="nota">Atualizada em 13/12/2026.</p>`;

const TERMOS = `
  <p>Estes termos valem para as compras no site suaparanoia.com.br, da ${QUEM_SOMOS}.</p>
  <p><strong>Produtos e preços.</strong> Os preços estão em reais na loja do Brasil e em euro na Europe Collection. O valor final, com frete e descontos, aparece no checkout antes de você pagar. As fotos mostram a peça real; a cor pode variar um pouco de tela para tela.</p>
  <p><strong>Pagamento.</strong> No Brasil: Pix, cartão (até 12x, com as parcelas sem juros indicadas no site) e boleto, pelo Mercado Pago. Europe Collection: cartão ou PayPal. O pedido começa a ser produzido depois que o pagamento é aprovado.</p>
  <p><strong>Produção e entrega.</strong> Cada peça é produzida em até 5 dias úteis depois do pagamento e então vai para a transportadora escolhida. A data mostrada no checkout já conta a produção. Em Minas Gerais dá para retirar grátis em Ponte Nova, combinando pelo WhatsApp. A loja do Brasil entrega só no Brasil. A Europe Collection é produzida e enviada pela Printful, só para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.</p>
  <p><strong>Brindes e cupons.</strong> Com camiseta no carrinho, você pode escolher 1 brinde por pedido, pelo preço indicado no checkout. Cupons valem nas condições escritas em cada um e não se somam ao desconto por quantidade.</p>
  <p><strong>Trocas e devoluções.</strong> Você tem 7 dias depois de receber para desistir da compra ou pedir troca, como manda o Código de Defesa do Consumidor. A peça precisa estar sem uso e com etiqueta. Se a peça vier com defeito, a gente resolve. O dinheiro volta pela mesma forma de pagamento.</p>
  <p><strong>Conta.</strong> Você é responsável pelos dados que informa e pela sua senha. Seus dados são tratados como na <a href="#/privacidade">Política de privacidade</a>.</p>
  <p><strong>Contato.</strong> Qualquer problema, fale com a gente pelo e-mail ou WhatsApp acima antes de tudo.</p>
  <p class="nota">Atualizados em 13/12/2026.</p>`;

// Foto ampliada (Guilherme, 25/12): tocar numa foto do produto abre ela por cima da página, com X para fechar.
// Arrastar ou setas passam as fotos; Esc, X ou tocar fora fecham.
function abrirVisor(fotos, inicio) {
  const visor = document.createElement('div');
  visor.className = 'visor';
  visor.setAttribute('role', 'dialog');
  visor.setAttribute('aria-modal', 'true');
  visor.setAttribute('aria-label', 'Fotos do produto');
  visor.innerHTML = `
    <div class="visor-trilho">${fotos.map((f) => `<figure><img src="${esc(f.src)}" alt="${esc(f.alt)}" decoding="async"></figure>`).join('')}</div>
    <span class="visor-contador" aria-live="polite"></span>
    <button type="button" class="visor-fechar" aria-label="Fechar">&times;</button>
    ${fotos.length > 1 ? '<button type="button" class="visor-seta ant" aria-label="Foto anterior">&#8249;</button><button type="button" class="visor-seta prox" aria-label="Próxima foto">&#8250;</button>' : ''}`;
  document.body.appendChild(visor);
  document.documentElement.classList.add('visor-aberto');
  const trilho = visor.querySelector('.visor-trilho');
  const contador = visor.querySelector('.visor-contador');
  const atual = () => Math.round(trilho.scrollLeft / trilho.clientWidth);
  const marcar = () => { contador.textContent = fotos.length > 1 ? `${atual() + 1} / ${fotos.length}` : ''; };
  const ir = (i, suave = true) => trilho.scrollTo({ left: Math.max(0, Math.min(fotos.length - 1, i)) * trilho.clientWidth, behavior: suave ? 'smooth' : 'instant' });
  const fechar = () => {
    document.removeEventListener('keydown', teclas);
    window.removeEventListener('hashchange', fechar);
    document.documentElement.classList.remove('visor-aberto');
    visor.classList.add('saindo');
    setTimeout(() => visor.remove(), 180);
  };
  const teclas = (e) => {
    if (e.key === 'Escape') fechar();
    else if (e.key === 'ArrowRight') ir(atual() + 1);
    else if (e.key === 'ArrowLeft') ir(atual() - 1);
  };
  document.addEventListener('keydown', teclas);
  window.addEventListener('hashchange', fechar);
  trilho.addEventListener('scroll', marcar, { passive: true });
  visor.querySelector('.visor-fechar').addEventListener('click', fechar);
  visor.querySelector('.ant')?.addEventListener('click', () => ir(atual() - 1));
  visor.querySelector('.prox')?.addEventListener('click', () => ir(atual() + 1));
  // Tocar no fundo (fora da foto) fecha.
  trilho.addEventListener('click', (e) => { if (e.target.tagName !== 'IMG') fechar(); });
  requestAnimationFrame(() => { ir(inicio, false); marcar(); visor.querySelector('.visor-fechar').focus({ preventScroll: true }); });
}
document.addEventListener('click', (e) => {
  const img = e.target.closest('#produto-fotos img');
  if (!img) return;
  const todas = [...document.querySelectorAll('#produto-fotos img')];
  abrirVisor(todas.map((i) => ({ src: i.getAttribute('src'), alt: i.alt })), todas.indexOf(img));
});

async function iniciar() {
  try {
    const rota = sessionStorage.getItem('paranoia-rota');
    if (!location.hash && location.pathname === '/' && rota && !rota.startsWith('#/obrigado')) history.replaceState(null, '', rota);
  } catch { /* sem sessionStorage */ }
  if (/\/eu-collection\/?$/.test(location.pathname) && !location.hash) history.replaceState(null, '', `${location.pathname.replace(/eu-collection\/?$/, '')}#/eu-collection`);
  document.getElementById('ano').textContent = new Date().getFullYear();
  avisoDePrivacidade();
  mostrarConta();
  // O catálogo editado no app de gestão vem do servidor; sem servidor (ou se ele falhar), vale o produtos.json.
  const lerCatalogo = () => (MODO_DEMO ? Promise.reject() : fetch(`${API}/api/catalogo`).then((r) => (r.ok ? r.json() : Promise.reject())))
    .catch(() => fetch('produtos.json').then((r) => r.json()));
  const [catalogo, tabela] = await Promise.all([lerCatalogo(), fetch('frete-tabela.json').then((r) => r.json())]);
  // Promoção ligada no app: preço com desconto + preco_original. Ordem: cadastro mais novo primeiro
  // (ou a ordem salva à mão no app), sempre com as Novidades na frente.
  estado.produtos = (catalogo.ordem_manual ? catalogo.produtos : ordenarPorCadastro(catalogo.produtos)).map(comPromocao).map((p, i) => [p, i]).sort((a, b) => (b[0].novidade ? 1 : 0) - (a[0].novidade ? 1 : 0) || a[1] - b[1]).map(([p]) => p);
  estado.regras = catalogo.regras;
  estado.layout = catalogo.layout || null; // capa editada no app (banners, texto, cores)
  aplicarMarca();
  const $parcelasRodape = document.getElementById('parcelas-rodape');
  if ($parcelasRodape) $parcelasRodape.textContent = parcelas();
  estado.qualidade = catalogo.qualidade || [];
  estado.malha = catalogo.malha_por_modelo || {};
  estado.categoriasAcessorios = catalogo.categorias_acessorios || [];
  estado.qualidadePorModelo = catalogo.qualidade_por_modelo || {};
  estado.fichaPorModelo = catalogo.ficha_por_modelo || {};
  estado.tabelaFrete = tabela;
  estado.carrinho = estado.carrinho.filter((i) => produtoPorId(i.id));
  salvarCarrinho();
  ligarMenu();
  // Cabeçalho encolhe um pouco ao rolar a página.
  const topo = document.querySelector('.topo');
  let ultimoY = 0;
  const marcarRolagem = () => {
    const y = window.scrollY;
    topo.classList.toggle('rolou', y > 40);
    ultimoY = y;
  };
  const medirTopo = () => document.documentElement.style.setProperty('--altura-topo', `${topo.offsetHeight + 0}px`);
  medirTopo();
  window.addEventListener('resize', medirTopo);
  window.addEventListener('scroll', marcarRolagem, { passive: true });
  marcarRolagem();
  document.getElementById('bandeiras-rodape').innerHTML = bandeiras(TODAS);
  // hashchange e popstate podem vir juntos: só desenha de novo se a rota mudou.
  const aoMudarRota = () => { if (rotaAtual() !== rotaAnterior) rotear(); };
  window.addEventListener('hashchange', aoMudarRota);
  window.addEventListener('popstate', aoMudarRota);
  ligarLinksDeVerdade();
  rotear();
  if (PREVIA) return ligarPrevia();
  iniciarCaptura();
}

// Links /p/<id> e /c/<estilo> (que o Google segue) abrem dentro da loja, sem recarregar a página.
// Fora da página inicial (ex.: entrou direto em /p/<id>), os links com # também trocam de página sem recarregar.
function ligarLinksDeVerdade() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    let rota = '';
    if (/^\/(p|c)\/[^/?#]+/.test(href)) rota = `#${href}`;
    else if (href.startsWith('#/') && location.pathname !== '/') rota = href;
    if (!rota) return;
    e.preventDefault();
    if (location.pathname === '/') { location.hash = rota; return; }
    history.pushState(null, '', `/${rota}`);
    rotear();
  });
}

// Fontes que o app deixa escolher (css/fontes.css). A Lufga veio dos arquivos do Guilherme.
const FONTES = {
  titulo: { manufacturing: '', unifraktur: "'UnifrakturCook', 'Manufacturing Consent', serif", metalmania: "'Metal Mania', 'Manufacturing Consent', serif" },
  texto: { atual: '', montserrat: "'Montserrat', system-ui, sans-serif", poppins: "'Poppins', system-ui, sans-serif", lufga: "'Lufga', 'Poppins', system-ui, sans-serif" },
};

// Cores, fontes e faixa do topo, escolhidas no app (Layout > Identidade da marca / Cabeçalho).
function aplicarMarca() {
  const cores = estado.layout?.cores || {};
  const raiz = document.documentElement.style;
  const cor = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');
  // Prévia de teste: destaque fixo Verde-lima (Identidade da marca) e fundo #222222.
  void cor; raiz.setProperty('--destaque', '#c9eb3f'); raiz.setProperty('--preto', '#222222');
  const fontes = estado.layout?.fontes || {};
  const titulo = FONTES.titulo[fontes.titulo] || '';
  const texto = FONTES.texto[fontes.texto] || '';
  if (titulo) raiz.setProperty('--marca', titulo); else raiz.removeProperty('--marca');
  if (texto) { raiz.setProperty('--texto', texto); raiz.setProperty('--mono', texto); } else { raiz.removeProperty('--texto'); raiz.removeProperty('--mono'); }
  // Faixa do topo (#aviso-topo): sem nada salvo no app, fica o texto que já vem no index.html.
  const faixa = document.getElementById('aviso-topo');
  if (!faixa) return;
  if (!aplicarMarca.original) aplicarMarca.original = faixa.innerHTML;
  const anuncio = estado.layout?.anuncio;
  faixa.hidden = anuncio?.ativo === false;
  if (anuncio?.texto) {
    faixa.textContent = '';
    const alvo = anuncio.link ? Object.assign(document.createElement('a'), { href: linkDoApp(anuncio.link), ...(anuncio.link === AVISE_DROP ? { target: '_blank', rel: 'noopener' } : {}) }) : faixa;
    alvo.textContent = anuncio.texto;
    if (alvo !== faixa) faixa.append(alvo);
  } else faixa.innerHTML = aplicarMarca.original;
}

function ligarPrevia() {
  document.documentElement.classList.add('modo-previa');
  window.addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || ev.data?.tipo !== 'layout-previa') return;
    estado.layout = ev.data.layout || null;
    aplicarMarca();
    if (location.hash && location.hash !== '#/') { location.hash = '#/'; return; }
    const y = window.scrollY;
    paginaInicial();
    const alvo = ev.data.secao && document.querySelector(`[data-secao="${ev.data.secao}"]`);
    if (alvo) alvo.scrollIntoView({ block: 'start' }); else window.scrollTo(0, y);
  });
  window.parent.postMessage({ tipo: 'previa-pronta' }, location.origin);
}

iniciar();
