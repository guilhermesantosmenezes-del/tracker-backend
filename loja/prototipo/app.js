// Protótipo da PARANOIA (só para o Guilherme ver no celular). Nada aqui compra, cobra ou grava.
import { heroHtml, iniciarHero, pararHero } from './hero.js?v=P1';

const $app = document.getElementById('app');
const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
const celular = () => innerWidth < 861;
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = (v) => `R$ ${Number(v).toFixed(2).replace('.', ',')}`;
const eur = (v) => `€ ${Number(v).toFixed(2).replace('.', ',')}`;
const pequena = (u = '') => (/\/api\/img\/[a-z0-9]+$/.test(u) ? `${u}-p` : u.endsWith('.webp') && !u.endsWith('-p.webp') ? u.replace(/\.webp$/, '-p.webp') : u);
const limpo = (n) => String(n).replace(/^(camiseta|camisa|oversized|moletom|manga longa)\s*[-–•]?\s*/i, '').replace(/^(oversized|camiseta|manga longa)\s*[-–]?\s*/i, '').trim();
const titulo = (n) => limpo(n).toLowerCase().replace(/(^|[\s(])\S/g, (m) => m.toUpperCase());
const bonito = (v) => String(v).replace(/(^|\s)\S/g, (m) => m.toUpperCase());

let catalogo = [];
let regras = {};
let sacola = Number(sessionStorage.getItem('proto-sacola') || 0);
const porId = (id) => catalogo.find((p) => p.id === id);
const europa = (p) => p.colecao === 'europa';
const precoDe = (p) => Math.min(...p.variantes.map((v) => v.preco).filter(Boolean));
const precoEu = (p) => p.variantes[0]?.precos_exterior?.EUR || 0;

function avisar(t) {
  const a = document.getElementById('aviso');
  a.textContent = t; a.hidden = false;
  clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.hidden = true; }, 3600);
}
function atualizarSacola(pular) {
  document.getElementById('sacola-n').textContent = sacola;
  sessionStorage.setItem('proto-sacola', sacola);
  if (pular) { const b = document.getElementById('sacola'); b.classList.remove('pulo'); void b.offsetWidth; b.classList.add('pulo'); }
}
document.getElementById('sacola').addEventListener('click', () => avisar(sacola ? `Você pôs ${sacola} ${sacola > 1 ? 'peças' : 'peça'} na sacola. Neste protótipo a sacola não finaliza a compra.` : 'Sua sacola está vazia.'));
document.getElementById('voltar').addEventListener('click', () => (history.length > 1 ? history.back() : ir('/')));

// Barra do topo: transparente em cima, sólida ao rolar; some ao descer e volta ao subir.
let yAnt = 0;
addEventListener('scroll', () => {
  const y = scrollY, b = document.getElementById('barra');
  b.classList.toggle('cheia', y > 40);
  b.classList.toggle('escondida', y > yAnt && y > innerHeight * 0.9);
  yAnt = y;
}, { passive: true });

// ---------- rotas ----------
function ir(caminho) { history.pushState({}, '', caminho); rotear(); }
addEventListener('popstate', rotear);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || e.metaKey || e.ctrlKey) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || u.hash) return;
  e.preventDefault(); ir(u.pathname);
});
function rotear() {
  pararHero();
  scrollTo({ top: 0, behavior: 'instant' });
  const m = location.pathname.match(/^\/p\/([^/]+)/);
  document.getElementById('voltar').hidden = !m;
  if (m && porId(m[1])) produto(porId(m[1])); else home();
}

// ---------- home ----------
const ESTILOS = [['tudo', 'Tudo'], ['camiseta', 'Camisetas'], ['moletom', 'Moletons'], ['manga-longa', 'Manga longa'], ['acessorio', 'Acessórios']];
const qtdOpcoes = (p) => { const o = p.opcoes.find((x) => /estampa|cor/i.test(x.nome)); return o && o.valores.length > 1 ? `${o.valores.length} opções` : (p.opcoes.find((x) => x.nome === 'Modelo')?.valores.length > 1 ? 'Oversized e Básica' : ''); };
const cartao = (p) => `<a class="peca" href="/p/${esc(p.id)}"><div class="f"><img src="${esc(pequena(p.miniatura || p.imagens[0]))}" alt="${esc(titulo(p.nome))}" loading="lazy">${p.novidade ? '<span class="tag">Novidade</span>' : p.em_breve ? '<span class="tag">Em breve</span>' : ''}</div><div class="l"><h3>${esc(titulo(p.nome))}</h3><span class="p">${europa(p) ? eur(precoEu(p)) : brl(precoDe(p))}</span></div>${qtdOpcoes(p) ? `<small>${qtdOpcoes(p)}</small>` : ''}</a>`;

function home() {
  const br = catalogo.filter((p) => !europa(p) && !p.oculto);
  const eu = catalogo.filter((p) => europa(p) && !p.oculto);
  const frete = regras.frete_gratis_acima || 290;
  const pct = regras.desconto_quantidade?.find((f) => f.minimo === 3)?.percentual ?? 11;
  // Filas para arrastar (dedo no celular, arrastar ou setas no computador): a mesma linguagem do banner.
  const FILAS = [['camiseta', 'Camisetas'], ['moletom', 'Moletons e manga longa'], ['acessorio', 'Acessórios'], ['europa', 'Europe Collection']];
  const filas = FILAS.map(([c, nome]) => {
    const itens = c === 'europa' ? eu : br.filter((p) => (c === 'moletom' ? ['moletom', 'manga-longa'].includes(p.categoria) : p.categoria === c));
    if (!itens.length) return '';
    return `<section class="fila${c === 'europa' ? ' fila-eu' : ''}">
      <div class="fila-cab"><div>${c === 'europa' ? '<span class="olho">Enviada da Europa · em euro</span>' : ''}<h3>${nome}</h3></div><span class="fila-info">${itens.length} peças</span><div class="setas"><button data-s="-1" aria-label="Voltar">‹</button><button data-s="1" aria-label="Avançar">›</button></div></div>
      <div class="galeria" data-fila>${itens.map(cartao).join('')}</div>
      <div class="arraste" aria-hidden="true">${itens.slice(0, Math.min(itens.length, 8)).map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
    </section>`;
  }).join('');
  $app.innerHTML = `
    ${heroHtml()}
    <div class="ofertas"><span><b>Frete grátis</b> acima de ${brl(frete)}</span><span><b>Leve 3</b> camisetas, pague ${pct}% menos</span><span><b>${regras.parcelas_sem_juros || 2}x</b> sem juros</span></div>
    <div class="w">
      <div class="intro" id="colecao"><h2 class="titulo">Peças do Brasil</h2><p>Camisetas, moletons e acessórios feitos em Minas. Produção em até ${regras.dias_producao || 5} dias úteis.</p></div>
      ${filas}
      ${'' && eu.length ? `<section class="europa"><a href="/p/${esc(eu[0].id)}"><img src="${esc(pequena(eu[0].miniatura || eu[0].imagens[0]))}" alt="" loading="lazy"></a><div class="t"><span class="olho">Enviada da Europa · em euro</span><h2 class="titulo">Europe Collection</h2><p style="color:var(--suave)">Feita sob encomenda para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.</p><div class="min">${eu.slice(1, 4).map((p) => `<a href="/p/${esc(p.id)}"><img src="${esc(pequena(p.miniatura || p.imagens[0]))}" alt="${esc(titulo(p.nome))}" loading="lazy"></a>`).join('')}</div><a class="botao" href="/p/${esc(eu[0].id)}">Ver a coleção</a></div></section>` : ''}
    </div>
    <footer class="rodape">PARANOIA · protótipo para aprovação. Os preços e as peças são os da loja.</footer>`;
  iniciarHero({ produtoPorId: porId, brl, parcelas: regras.parcelas_sem_juros || 2 });
  {
    document.querySelectorAll('[data-fila]').forEach((g) => {
      const pontos = [...g.nextElementSibling.children];
      g.addEventListener('scroll', () => {
        const k = Math.round((g.scrollLeft / Math.max(1, g.scrollWidth - g.clientWidth)) * (pontos.length - 1));
        pontos.forEach((p, i) => p.classList.toggle('on', i === k));
      }, { passive: true });
      g.parentElement.querySelectorAll('.setas button').forEach((b) => b.addEventListener('click', () => g.scrollBy({ left: Number(b.dataset.s) * g.clientWidth * 0.8, behavior: 'smooth' })));
      // Arrastar com o mouse no computador.
      let x0 = null, s0 = 0, arrastou = false;
      g.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') return; x0 = e.clientX; s0 = g.scrollLeft; arrastou = false; g.style.scrollSnapType = 'none'; });
      addEventListener('pointermove', (e) => { if (x0 === null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 6) arrastou = true; g.scrollLeft = s0 - dx; });
      addEventListener('pointerup', () => { if (x0 === null) return; x0 = null; g.style.scrollSnapType = ''; });
      g.addEventListener('click', (e) => { if (arrastou) { e.preventDefault(); e.stopPropagation(); arrastou = false; } }, true);
    });
  }
}

// ---------- produto: a cena ----------
function grupos(p) {
  // Cada estampa/cor com as suas fotos; peça sem estampa vira um grupo só.
  const iE = p.opcoes.findIndex((o) => o.nome !== 'Modelo' && !/tamanho/i.test(o.nome) && o.valores.length > 1);
  const mapa = p.foto_variacao || {};
  if (iE < 0) return { iE, lista: [{ nome: titulo(p.nome), valor: '', fotos: p.imagens.slice(0, 3) }] };
  const nomeOp = p.opcoes[iE].nome;
  return {
    iE,
    lista: p.opcoes[iE].valores.map((v) => {
      const f = mapa[`${nomeOp}=${v}`];
      const fotos = (Array.isArray(f) ? f : f ? [f] : []).filter(Boolean);
      return { nome: bonito(v), valor: v, fotos: fotos.length ? fotos.slice(0, 3) : p.imagens.slice(0, 3) };
    }),
  };
}

function voarContagem(caixa, palco) {
  const w = palco.clientWidth, h = palco.clientHeight;
  const pos = celular()
    ? [[0.22, -0.52, -0.36], [0.17, 0.5, -0.44], [0.16, -0.5, 0.3], [0.2, 0.52, 0.22]]
    : [[0.2, -0.62, -0.3], [0.15, 0.6, -0.4], [0.14, -0.6, 0.26], [0.18, 0.62, 0.2]];
  [...caixa.children].forEach((v) => { if (reduz) { v.remove(); return; } v.animate([{ opacity: 1 }, { opacity: 0, transform: `${v.style.transform} scale(.3)` }], { duration: 350, easing: 'ease-in', fill: 'forwards' }).onfinish = () => v.remove(); });
  pos.forEach(([tam, fx, fy], k) => {
    const cw = w * tam, ch = cw * 0.733;
    const c = document.createElement('div');
    c.className = 'caco';
    c.style.cssText = `width:${cw}px;height:${ch}px;margin:${-ch / 2}px 0 0 ${-cw / 2}px`;
    c.innerHTML = `<b style="--t:${4 + (k % 4)}s;--dx:${(k % 2 ? 1 : -1) * (8 + k * 2)}px;--dy:${(k % 3 ? -1 : 1) * (10 + k)}px;animation-delay:${-k * 0.7}s"><i></i></b>`;
    const fim = `translate(${fx * w}px,${fy * h}px) rotate(${(k % 2 ? 1 : -1) * (6 + k * 3)}deg)`;
    c.style.transform = fim;
    caixa.appendChild(c);
    if (!reduz) c.animate([{ transform: 'translate(0,0) scale(.2)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: fim, opacity: 1 }], { duration: 1000, delay: 180 + k * 70, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
  });
}

function produto(p) {
  const { iE, lista } = grupos(p);
  const iTam = p.opcoes.findIndex((o) => /tamanho/i.test(o.nome));
  const iMod = p.opcoes.findIndex((o) => o.nome === 'Modelo');
  const ehEu = europa(p);
  const escolha = p.opcoes.map((o) => (o.valores.length === 1 ? o.valores[0] : ''));
  let atual = 0, gramatura = '', ocupado = false;
  const comGramatura = () => p.gramaturas && (iMod < 0 || /oversized/i.test(escolha[iMod] || p.opcoes[iMod].valores[0]));
  const destaques = () => {
    const pm = p.destaques_por_modelo || {};
    const m = iMod >= 0 ? (escolha[iMod] || p.opcoes[iMod].valores[0]) : Object.keys(pm)[0];
    return (pm[m] || p.destaques || []).slice(0, 4);
  };
  const preco = () => {
    const cand = p.variantes.filter((v) => v.valores.every((val, i) => !escolha[i] || i === iTam || val === escolha[i]));
    return ehEu ? eur(precoEu(p)) : brl(cand.length ? Math.min(...cand.map((v) => v.preco)) : precoDe(p));
  };
  const relacionados = catalogo.filter((x) => x.id !== p.id && !x.oculto && europa(x) === ehEu).sort((a, b) => (a.categoria === p.categoria) - (b.categoria === p.categoria)).slice(0, 4);
  const medidas = !ehEu && p.categoria === 'camiseta';

  $app.innerHTML = `
    <section class="cena" id="cena" aria-label="${esc(titulo(p.nome))}">
      <div class="cena-nome" aria-hidden="true"><div id="nome-fundo"></div></div>
      <div class="palco" id="palco"><div class="leque" id="leque"></div><div class="voo" id="voo" aria-hidden="true"></div><div class="dica-foto" id="dica" aria-hidden="true"></div></div>
      <div class="dock">
        <div class="cena-titulo"><small>${esc(titulo(p.nome))}${iMod >= 0 && p.opcoes[iMod].valores.length === 1 ? ` · ${esc(p.opcoes[iMod].valores[0])}` : ''}</small><h1 id="nome-op"></h1></div>
        ${lista.length > 1 ? `<div class="estampas" role="group" aria-label="Estampas">${lista.map((g, i) => `<button type="button" data-i="${i}" aria-label="${esc(g.nome)}" aria-pressed="${!i}"><img src="${esc(pequena(g.fotos[0]))}" alt=""></button>`).join('')}</div>` : ''}
        <div class="comprar"><button class="botao" id="abrir"><span id="abrir-txt">${p.em_breve ? 'Avise-me quando chegar' : 'Escolher tamanho'}</span><b id="preco">${preco()}</b></button></div>
      </div>
      <div class="veu" id="veu"></div>
      <div class="folha" id="folha" role="dialog" aria-label="Escolher e pôr na sacola">
        <div class="folha-cab"><strong id="folha-nome"></strong><button id="fechar" aria-label="Fechar">×</button></div>
        <div id="folha-opcoes"></div>
        <button class="botao" id="por-btn" disabled>Pôr na sacola</button>
        <p class="nota">${ehEu ? 'Feita sob encomenda e enviada da Europa.' : `Produção em até ${regras.dias_producao || 5} dias úteis · troca em 7 dias`}</p>
      </div>
    </section>
    <div class="w">
      <section class="cena-texto"><span class="olho">A peça</span><ul class="frases" id="frases" style="margin-top:22px"></ul></section>
      ${p.descricao ? `<section class="cena-texto"><span class="olho">Sobre</span><p class="desc" style="margin-top:18px">${esc(p.descricao)}</p></section>` : ''}
      <section class="detalhes">
        <div><h3>${ehEu ? 'Envio pela Europa' : 'Frete e prazo'}</h3>${ehEu ? '<p>Para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido. Não vai para o Brasil.</p>' : `<p>Frete grátis acima de ${brl(regras.frete_gratis_acima || 290)}.</p><form class="frete" id="frete"><input inputmode="numeric" maxlength="9" placeholder="Seu CEP" aria-label="CEP"><button class="botao">Calcular</button></form><div class="frete-res" id="frete-res"></div>`}</div>
        <div><h3>Tamanho</h3><p>${medidas ? 'Corte largo na Oversized. Confira as medidas antes de escolher.' : 'Tamanho único ou indicado na foto.'}</p>${medidas ? '<button class="link" id="ver-medidas">Ver tabela de medidas</button>' : ''}</div>
        <div><h3>Pagamento e trocas</h3><p>${ehEu ? 'Cartão ou PayPal, em euro.' : `Pix, boleto ou cartão em até ${regras.parcelas_sem_juros || 2}x sem juros.`} Troca em até 7 dias depois de receber.</p></div>
      </section>
      ${relacionados.length ? `<section class="combina"><span class="olho">Combina com</span><h2 class="titulo" style="margin:10px 0 26px">Complete o look</h2><div class="galeria">${relacionados.map(cartao).join('')}</div></section>` : ''}
    </div>
    <footer class="rodape">PARANOIA · protótipo para aprovação.</footer>`;

  const leque = document.getElementById('leque');
  const palco = document.getElementById('palco');
  let ordem = [0, 1, 2];
  const pintarLeque = () => [...leque.children].forEach((c, k) => { c.dataset.p = String(ordem.indexOf(k)); });
  const pintarDica = () => { const n = ordem.length; document.getElementById('dica').innerHTML = n > 1 ? Array.from({ length: n }, (_, k) => `<i class="${ordem[0] === k ? 'on' : ''}"></i>`).join('') : ''; };
  const montarLeque = (dir) => {
    const g = lista[atual];
    const velhos = [...leque.children];
    const novas = g.fotos.map((f, k) => Object.assign(document.createElement('div'), { className: 'carta', innerHTML: `<img src="${esc(f)}" alt="${esc(`${g.nome}, foto ${k + 1}`)}" draggable="false">` }));
    ordem = novas.map((_, k) => k);
    leque.append(...novas);
    novas.forEach((c, k) => { c.dataset.p = String(k); });
    pintarDica();
    if (!dir || reduz) { velhos.forEach((v) => v.remove()); return; }
    velhos.forEach((v) => {
      v.style.transition = 'none';
      v.animate([{ transform: getComputedStyle(v).transform, opacity: 1 }, { transform: `translateX(${-dir * 90}vw) rotate(${-dir * 24}deg) scale(.8)`, opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.6,0,.4,1)', fill: 'forwards' }).onfinish = () => v.remove();
    });
    novas.forEach((c, k) => {
      const fim = getComputedStyle(c).transform;
      c.animate([{ transform: `translateX(${dir * 90}vw) rotate(${dir * 22}deg)`, opacity: 0 }, { transform: fim === 'none' ? 'none' : fim, opacity: 1 }], { duration: 850, delay: 100 + (2 - k) * 70, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    });
  };
  const ajustarNome = (el, max) => { el.style.fontSize = ''; for (let t = max; t > 16 && el.scrollWidth > el.parentElement.clientWidth; t--) el.style.fontSize = `${t}px`; };
  const mostrar = (i, dir) => {
    atual = (i + lista.length) % lista.length;
    if (iE >= 0) escolha[iE] = lista[atual].valor;
    const g = lista[atual];
    const nome = document.getElementById('nome-op');
    nome.innerHTML = g.nome.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ');
    ajustarNome(nome, celular() ? 30 : 44);
    const t = esc(g.nome.toUpperCase());
    document.getElementById('nome-fundo').innerHTML = `<span>${t}</span><span>${t}</span><span>${t}</span><span>${t}</span>`;
    document.querySelectorAll('.estampas button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.i) === atual));
    document.querySelector('.estampas button[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    document.getElementById('preco').textContent = preco();
    montarLeque(dir);
    voarContagem(document.getElementById('voo'), palco);
    if (dir && !reduz) nome.querySelectorAll('span').forEach((s, k) => s.animate([{ transform: 'translateY(70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 650, delay: 200 + k * 70, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    desenharFolha();
  };
  const trocar = (dir) => { if (ocupado || lista.length < 2) return; ocupado = true; setTimeout(() => { ocupado = false; }, 500); mostrar(atual + dir, dir); };

  // Tocar na carta da frente passa para a próxima foto da mesma estampa (o leque gira).
  leque.addEventListener('click', () => { if (leque.children.length < 2 || movido) return; ordem.push(ordem.shift()); pintarLeque(); pintarDica(); });
  // Arrastar para o lado troca a estampa (a cena inteira muda).
  let x0 = null, y0 = 0, movido = false;
  const cena = document.getElementById('cena');
  cena.addEventListener('pointerdown', (e) => { if (e.target.closest('.folha, .dock')) return; x0 = e.clientX; y0 = e.clientY; movido = false; });
  cena.addEventListener('pointermove', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 12) movido = true; });
  cena.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) trocar(dx < 0 ? 1 : -1);
    setTimeout(() => { movido = false; }, 0);
  });
  document.querySelectorAll('.estampas button').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.i); if (i !== atual) { if (!ocupado) { ocupado = true; setTimeout(() => { ocupado = false; }, 500); mostrar(i, i > atual ? 1 : -1); } } }));
  addEventListener('keydown', function tecla(e) { if (!document.getElementById('cena')) { removeEventListener('keydown', tecla); return; } if (e.key === 'ArrowRight') trocar(1); if (e.key === 'ArrowLeft') trocar(-1); });

  // Folha de tamanho, dentro da cena.
  const folha = document.getElementById('folha');
  const veu = document.getElementById('veu');
  const abrir = (sim) => { folha.classList.toggle('aberta', sim); veu.classList.toggle('on', sim); };
  document.getElementById('abrir').addEventListener('click', () => { if (p.em_breve) { avisar('Você vai receber um aviso quando ela chegar (no protótipo, nada é enviado).'); return; } abrir(true); });
  document.getElementById('fechar').addEventListener('click', () => abrir(false));
  veu.addEventListener('click', () => abrir(false));
  function desenharFolha() {
    document.getElementById('folha-nome').textContent = `${titulo(p.nome)}${iE >= 0 ? ` · ${lista[atual].nome}` : ''}`;
    const blocos = [];
    if (iMod >= 0 && p.opcoes[iMod].valores.length > 1) blocos.push(`<div class="rotulo">Modelo</div><div class="chips dois">${p.opcoes[iMod].valores.map((v) => { const pr = Math.min(...p.variantes.filter((x) => x.valores[iMod] === v).map((x) => x.preco)); return `<button data-op="${iMod}" data-v="${esc(v)}" aria-pressed="${escolha[iMod] === v}">${esc(bonito(v))}<small>${brl(pr)}</small></button>`; }).join('')}</div>`);
    if (comGramatura()) blocos.push(`<div class="rotulo">Malha</div><div class="chips dois">${['170g', '240g'].map((g) => `<button data-g="${g}" aria-pressed="${gramatura === g}">${g.replace('g', ' g')}<small>${g === '240g' ? 'mais encorpada' : 'mais leve'}</small></button>`).join('')}</div>`);
    if (iTam >= 0) {
      const disp = (v) => p.variantes.some((x) => x.disponivel !== false && x.valores[iTam] === v && x.valores.every((val, i) => i === iTam || !escolha[i] || val === escolha[i]));
      blocos.push(`<div class="rotulo">Tamanho ${medidas ? '<a href="#" id="medidas-folha">Medidas</a>' : ''}</div><div class="chips">${p.opcoes[iTam].valores.map((v) => `<button data-op="${iTam}" data-v="${esc(v)}" aria-pressed="${escolha[iTam] === v}" ${disp(v) ? '' : 'disabled style="opacity:.35"'}>${esc(v)}</button>`).join('')}</div>`);
    }
    document.getElementById('folha-opcoes').innerHTML = blocos.join('');
    document.querySelectorAll('#folha-opcoes button').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.g) gramatura = b.dataset.g; else escolha[Number(b.dataset.op)] = b.dataset.v;
      if (!comGramatura()) gramatura = '';
      desenharFolha();
    }));
    document.getElementById('medidas-folha')?.addEventListener('click', (e) => { e.preventDefault(); verMedidas(); });
    const pronto = escolha.every(Boolean) && (!comGramatura() || gramatura);
    const bt = document.getElementById('por-btn');
    bt.disabled = !pronto;
    bt.textContent = pronto ? `Pôr na sacola · ${preco()}` : `Escolha ${!escolha[iMod] && iMod >= 0 ? 'o modelo' : comGramatura() && !gramatura ? 'a malha' : 'o tamanho'}`;
    document.getElementById('preco').textContent = preco();
  }
  document.getElementById('por-btn').addEventListener('click', () => {
    // A foto da frente voa até a sacola.
    const frente = [...leque.children].find((c) => c.dataset.p === '0');
    const de = frente.getBoundingClientRect(), para = document.getElementById('sacola').getBoundingClientRect();
    abrir(false);
    if (!reduz) {
      const v = Object.assign(document.createElement('div'), { className: 'voando', innerHTML: frente.innerHTML });
      Object.assign(v.style, { left: `${de.left}px`, top: `${de.top}px`, width: `${de.width}px`, height: `${de.height}px` });
      document.body.appendChild(v);
      v.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${para.left + para.width / 2 - de.left - de.width / 2}px, ${para.top + para.height / 2 - de.top - de.height / 2}px) scale(.08) rotate(20deg)`, opacity: .6 }], { duration: 750, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' }).onfinish = () => { v.remove(); sacola += 1; atualizarSacola(true); };
    } else { sacola += 1; atualizarSacola(true); }
    document.getElementById('abrir-txt').textContent = 'Na sacola ✓ · pôr outra';
    escolha[iTam] = '';
    desenharFolha();
  });

  // A peça: frases grandes; o box verde se estica quando a frase aparece.
  document.getElementById('frases').innerHTML = destaques().map(([t, s]) => `<li><strong>${esc(t)}</strong><span>${esc(s)}</span></li>`).join('');
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); } }), { threshold: 0.8 });
  document.querySelectorAll('#frases li').forEach((li) => io.observe(li));

  function verMedidas() {
    const m = iMod >= 0 ? (escolha[iMod] || p.opcoes[iMod].valores[0]) : 'oversized';
    const src = /b[aá]sica/i.test(m) ? 'img/medidas/basica.webp' : 'img/medidas/oversized.webp';
    const d = Object.assign(document.createElement('div'), { className: 'medidas', innerHTML: `<img src="${src}" alt="Tabela de medidas">` });
    d.addEventListener('click', () => d.remove());
    document.body.appendChild(d);
  }
  document.getElementById('ver-medidas')?.addEventListener('click', verMedidas);
  document.getElementById('frete')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cep = e.currentTarget.querySelector('input').value.replace(/\D/g, '');
    const res = document.getElementById('frete-res');
    if (cep.length !== 8) { res.innerHTML = '<span>Digite os 8 números do CEP.</span>'; return; }
    res.innerHTML = '<span>Calculando…</span>';
    const v = p.variantes.find((x) => x.disponivel !== false && x.valores.every((val, i) => !escolha[i] || i === iTam || val === escolha[i])) || p.variantes[0];
    try {
      const r = await fetch('/api/frete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ itens: [{ id: p.id, variante: v.id + (p.gramaturas && /oversized/i.test(v.valores.join(' ')) ? '~240g' : ''), qtd: 1 }], destino: { pais: 'BR', cep } }) });
      const j = await r.json();
      if (!j.opcoes?.length) throw new Error(j.erro || 'sem opções');
      const dias = regras.dias_producao || 5;
      res.innerHTML = j.opcoes.slice(0, 3).map((o) => `<div><span>${esc(o.nome)} · até ${o.dias + dias} dias úteis</span><b>${o.preco ? brl(o.preco) : 'Grátis'}</b></div>`).join('');
    } catch (err) { res.innerHTML = `<span>${esc(err.message)}</span>`; }
  });

  mostrar(0, 0);
  addEventListener('resize', function r() { if (!document.getElementById('cena')) { removeEventListener('resize', r); return; } ajustarNome(document.getElementById('nome-op'), celular() ? 30 : 44); });
}

// ---------- início ----------
(async () => {
  atualizarSacola(false);
  try {
    const r = await fetch('/api/catalogo');
    const j = await r.json();
    catalogo = j.produtos || [];
    regras = j.regras || {};
  } catch { $app.innerHTML = '<p style="padding:120px 20px;text-align:center">Não consegui carregar as peças. Recarregue a página.</p>'; return; }
  rotear();
})();
