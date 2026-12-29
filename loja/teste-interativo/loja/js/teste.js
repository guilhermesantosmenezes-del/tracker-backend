// Propostas da página de produto (só para prints): ?pp=a|b|c
document.documentElement.dataset.pp = (location.search.match(/pp=([abc])/) || [])[1] || 'b';
// Prévia de teste (paranoia-teste): vitrine animada da home e efeitos da página de produto.
// Só existe no teste; a loja oficial não carrega este arquivo.

const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// As 9 camisetas que têm o desenho da estampa separado (foto -3, Reign in Hell usa -6) e a foto vestida (-1).
const PECAS = [
  ['camiseta-hellbound', 'Hellbound'],
  ['camiseta-bad-to-my-world', 'Bad to my World'],
  ['camiseta-doomed-club', 'Doomed Club'],
  ['camiseta-negative-mental-attitude', 'Negative Mental Attitude'],
  ['camiseta-dead-inside', 'Dead Inside'],
  ['camiseta-reign-in-hell', 'Reign in Hell', 6],
  ['camiseta-guilty-conscience', 'Guilty Conscience'],
  ['camiseta-doomsday', 'Doomsday'],
  ['camiseta-the-weight-of-lies', 'The Weight of Lies'],
].map(([id, nome, arte]) => ({ id, nome, mock: `img/produtos/${id}-1.webp`, arte: `img/produtos/${id}-${arte || 3}.webp` }));

// ---------- home: vitrine animada (1ª tela) ----------
let hero = null;

export function heroHtml() {
  return `<section class="hero3" id="hero3" aria-roledescription="carrossel" aria-label="Camisetas PARANOIA">
    <div class="hero3-logo"><img src="img/logo-hd.webp" alt="" width="1419" height="678"></div>
    <div class="hero3-cena"><div class="hero3-pilha" id="hero3-pilha"></div></div>
    <div class="hero3-lado">
      <button type="button" class="hero3-seta" data-ir="-1" aria-label="Anterior"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg></button>
      <div class="hero3-pontos" id="hero3-pontos">${PECAS.map((p, i) => `<button type="button" data-i="${i}" aria-label="${esc(p.nome)}"></button>`).join('')}</div>
      <button type="button" class="hero3-seta" data-ir="1" aria-label="Próxima"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>
    <div class="hero3-info">
      <h2 class="hero3-nome" id="hero3-nome"></h2>
      <p class="hero3-preco" id="hero3-preco"></p>
      <div class="hero3-acoes">
        <a class="botao" id="hero3-ver" href="#/">Ver a peça</a>
        <a class="botao botao-vazio hero3-todas" href="#colecao">Ver todas as peças</a>
      </div>
    </div>
  </section>`;
}

export function iniciarHero({ produtoPorId, brl, parcelas }) {
  pararHero();
  const raiz = document.getElementById('hero3');
  if (!raiz) return;
  const lista = PECAS.filter((p) => { const x = produtoPorId(p.id); return x && !x.oculto; });
  if (!lista.length) { raiz.remove(); return; }
  const h = { atual: -1, timer: 0, ocupado: false, lista };
  hero = h;
  [...raiz.querySelectorAll('#hero3-pontos button')].forEach((b) => { if (!lista.some((p) => p.nome === b.getAttribute('aria-label'))) b.remove(); });
  lista.forEach((p) => [p.mock, p.arte].forEach((u) => { const i = new Image(); i.src = u; }));
  const cartao = (classe, src, alt) => Object.assign(document.createElement('div'), { className: `hero3-cartao ${classe}`, innerHTML: `<img src="${src}" alt="${esc(alt)}" draggable="false">` });
  const montar = (i, dir) => {
    const p = lista[i];
    const x = produtoPorId(p.id);
    const preco = Math.min(...x.variantes.map((v) => v.preco).filter(Boolean));
    raiz.querySelector('#hero3-nome').innerHTML = p.nome.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ');
    raiz.querySelector('#hero3-preco').innerHTML = `<b>${brl(preco)}</b> · ou ${parcelas}x de ${brl(preco / parcelas)} sem juros`;
    raiz.querySelector('#hero3-ver').href = `/p/${p.id}`;
    raiz.querySelectorAll('#hero3-pontos button').forEach((b, k) => b.setAttribute('aria-current', k === i));
    const pilha = raiz.querySelector('#hero3-pilha');
    const velhos = [...pilha.children];
    const arte = cartao('arte', p.arte, `Estampa ${p.nome}`);
    const mock = cartao('mock', p.mock, `Camiseta ${p.nome} vestida`);
    pilha.append(arte, mock);
    if (reduz || !dir) { velhos.forEach((v) => v.remove()); return; }
    const off = dir * 60;
    velhos.forEach((v) => {
      const t = getComputedStyle(v).transform;
      v.animate([{ transform: t, opacity: 1 }, { transform: `translateX(${-off}vw) rotate(${-dir * 18}deg) scale(.8)`, opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.6,0,.4,1)', fill: 'forwards' }).onfinish = () => v.remove();
    });
    [arte, mock].forEach((c, k) => {
      const fim = getComputedStyle(c).transform;
      c.animate([{ transform: `translateX(${off}vw) rotate(${dir * 20}deg)`, opacity: 0 }, { transform: fim, opacity: 1 }], { duration: 850, delay: 120 + k * 90, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    });
    raiz.querySelectorAll('#hero3-nome span').forEach((s, k) => s.animate([{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, delay: 250 + k * 70, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
  };
  const ir = (i, dir) => {
    if (hero !== h || h.ocupado) return;
    const n = lista.length;
    i = (i + n) % n;
    if (i === h.atual) return;
    if (dir === undefined) dir = ((i - h.atual + n) % n) <= n / 2 ? 1 : -1;
    h.atual = i; h.ocupado = true; setTimeout(() => { h.ocupado = false; }, 450);
    montar(i, h.atual === -1 ? 0 : dir);
    reiniciar();
  };
  const reiniciar = () => { clearInterval(h.timer); if (!reduz && hero === h) h.timer = setInterval(() => ir(h.atual + 1, 1), 6000); };
  h.parar = () => clearInterval(h.timer);
  raiz.querySelectorAll('.hero3-seta').forEach((b) => b.addEventListener('click', () => ir(h.atual + Number(b.dataset.ir), Number(b.dataset.ir))));
  raiz.querySelectorAll('#hero3-pontos button').forEach((b, k) => b.addEventListener('click', () => ir(k)));
  raiz.querySelector('.hero3-todas').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('colecao')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  let x0 = null;
  raiz.addEventListener('pointerdown', (e) => { if (!e.target.closest('a,button')) x0 = e.clientX; });
  raiz.addEventListener('pointerup', (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) ir(h.atual + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); });
  raiz.addEventListener('mouseenter', () => clearInterval(h.timer));
  raiz.addEventListener('mouseleave', reiniciar);
  h.atual = 0; montar(0, 0); reiniciar();
}

export function pararHero() { if (hero) { hero.parar?.(); hero = null; } }
document.addEventListener('visibilitychange', () => { if (hero) { if (document.hidden) hero.parar?.(); } });

// ---------- página de produto ----------
// Nome em linhas: uma palavra por linha; palavras curtas ("to", "my") podem dividir a linha.
export function linhasDe(nome) {
  const ps = String(nome).split(/\s+/).filter(Boolean);
  const l = [];
  ps.forEach((w) => { const u = l[l.length - 1]; if (ps.length > 2 && u && (w.length <= 3 || u.length <= 3) && u.length + w.length <= 8) l[l.length - 1] = `${u} ${w}`; else l.push(w); });
  return l;
}

// Escreve o nome uma palavra por linha, do maior tamanho que cabe na largura do elemento.
export function nomeGrande(el, nome, maximo) {
  if (!el) return;
  el.innerHTML = linhasDe(nome).map((l) => `<span>${esc(l)}</span>`).join('');
  el.style.fontSize = '100px';
  const larg = Math.max(...[...el.children].map((x) => x.scrollWidth)) || 1;
  const caixa = el.clientWidth || el.parentElement.clientWidth;
  el.style.fontSize = `${Math.floor(Math.min(maximo, (100 * caixa) / larg))}px`;
}

// Nome gigante numa linha só, atrás da peça, repetido e andando devagar (como no vídeo).
export function giganteLinha(el, nome) {
  if (!el) return;
  const t = esc(String(nome).toUpperCase());
  el.innerHTML = `<span>${t}</span><span>${t}</span><span>${t}</span><span>${t}</span>`;
}

export function gigante(el, nome) {
  if (!el) return;
  const linhas = linhasDe(String(nome).toUpperCase());
  el.innerHTML = linhas.map((l) => `<span>${esc(l)}</span>`).join('');
  el.style.fontSize = '100px';
  const larg = Math.max(...[...el.children].map((x) => x.scrollWidth)) || 1;
  const alto = Math.min(innerHeight, 900);
  el.style.fontSize = `${Math.floor(Math.min((100 * innerWidth * 0.94) / larg, (alto * 0.86) / (linhas.length * 0.86)))}px`;
}

// Logo da contagem (5 riscos), branco e reto, voando em volta da foto do meio.
export function voarContagem(caixa, dir = 1) {
  if (!caixa) return;
  const foto = caixa.parentElement;
  const w = foto.clientWidth, hgt = foto.clientHeight;
  const celular = innerWidth < 861;
  const pos = celular
    ? [[0.17, -0.4, -0.4], [0.14, 0.4, -0.44], [0.13, -0.42, 0.2], [0.16, 0.41, 0.16]]
    : [[0.16, -0.46, -0.36], [0.13, 0.46, -0.42], [0.12, -0.46, 0.06], [0.14, 0.42, 0.3]];
  [...caixa.children].forEach((v) => { if (reduz) { v.remove(); return; } v.animate([{ opacity: 1 }, { opacity: 0, transform: `${v.style.transform} scale(.3)` }], { duration: 400, easing: 'ease-in', fill: 'forwards' }).onfinish = () => v.remove(); });
  pos.forEach(([tam, fx, fy], k) => {
    const cw = w * tam, ch = cw * 0.733;
    const c = document.createElement('div');
    c.className = 'caco';
    c.style.cssText = `width:${cw}px;height:${ch}px;margin:${-ch / 2}px 0 0 ${-cw / 2}px`;
    c.innerHTML = `<b style="--t:${4 + (k % 4)}s;--dx:${(k % 2 ? 1 : -1) * (8 + k * 2)}px;--dy:${(k % 3 ? -1 : 1) * (10 + k)}px;animation-delay:${-k * 0.7}s"><i></i></b>`;
    const fim = `translate(${fx * w}px,${fy * hgt}px)`;
    c.style.transform = fim;
    caixa.appendChild(c);
    if (!reduz) c.animate([{ transform: 'translate(0,0) scale(.2)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: fim, opacity: 1 }], { duration: 1100, delay: 200 + k * 60, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    void dir;
  });
}

// Recortes (só o modelo com a camiseta, sem o fundo) da 1ª foto de cada camiseta/moletom e de cada estampa.
// Feitos no teste com rembg (grátis); as fotos do catálogo não mudam.
export const RECORTES = {
"https://loja-paranoia-api.suaparanoia.workers.dev/api/img/mxo4jmb3bde3c9d1": "/img/recorte/e25505bb02.webp",
"https://loja-paranoia-api.suaparanoia.workers.dev/api/img/mxuyvnig68acd56e": "/img/recorte/2ebdb5c1ae.webp",
"https://loja-paranoia-api.suaparanoia.workers.dev/api/img/mxuyvq05dbdd3954": "/img/recorte/6ae55de188.webp",
"https://loja-paranoia-api.suaparanoia.workers.dev/api/img/mxuyvt770f31babd": "/img/recorte/e386142f4b.webp",
"https://loja-paranoia-api.suaparanoia.workers.dev/api/img/mxuyvvzr8b64bedf": "/img/recorte/ab8ea5c9b7.webp",
"img/produtos/camisa-manga-longa-death-blossom-1.webp": "/img/recorte/fdb60856b9.webp",
"img/produtos/camiseta-bad-to-my-world-1.webp": "/img/recorte/8f2cf4ed80.webp",
"img/produtos/camiseta-buried-1.webp": "/img/recorte/fa149ddaf6.webp",
"img/produtos/camiseta-cold-alone-alive-1.webp": "/img/recorte/9e2410cbea.webp",
"img/produtos/camiseta-cold-alone-alive-4.webp": "/img/recorte/e2b526de39.webp",
"img/produtos/camiseta-cursed-1.webp": "/img/recorte/faddb50e7a.webp",
"img/produtos/camiseta-dead-inside-1.webp": "/img/recorte/83588b6992.webp",
"img/produtos/camiseta-doomed-club-1.webp": "/img/recorte/cbf51be970.webp",
"img/produtos/camiseta-doomsday-1.webp": "/img/recorte/14064b79a5.webp",
"img/produtos/camiseta-evil-walks-beside-me-1.webp": "/img/recorte/249c55645f.webp",
"img/produtos/camiseta-fears-grow-old-1.webp": "/img/recorte/32d43c5419.webp",
"img/produtos/camiseta-guilty-conscience-1.webp": "/img/recorte/e563851c40.webp",
"img/produtos/camiseta-hellbound-1.webp": "/img/recorte/fd2b3a6496.webp",
"img/produtos/camiseta-negative-mental-attitude-1.webp": "/img/recorte/03d812328b.webp",
"img/produtos/camiseta-no-gods-no-masters-1.webp": "/img/recorte/dd64af087e.webp",
"img/produtos/camiseta-noroi-1.webp": "/img/recorte/bf82ad8608.webp",
"img/produtos/camiseta-oversized-blinding-faith-1.webp": "/img/recorte/635d0ee40b.webp",
"img/produtos/camiseta-oversized-blinding-faith-3.webp": "/img/recorte/ba377b477f.webp",
"img/produtos/camiseta-oversized-deadweight-1.webp": "/img/recorte/5cb79b5476.webp",
"img/produtos/camiseta-oversized-death-blossom-1.webp": "/img/recorte/e9fa97f460.webp",
"img/produtos/camiseta-oversized-deepest-hell-1.webp": "/img/recorte/7f63068d26.webp",
"img/produtos/camiseta-oversized-dont-forget-1.webp": "/img/recorte/3abaf9db81.webp",
"img/produtos/camiseta-oversized-doomed-1.webp": "/img/recorte/2821da471e.webp",
"img/produtos/camiseta-oversized-old-trauma-1.webp": "/img/recorte/5a837b75a5.webp",
"img/produtos/camiseta-oversized-v-o-i-d-1.webp": "/img/recorte/6b83d44193.webp",
"img/produtos/camiseta-reign-in-hell-1.webp": "/img/recorte/3efdcbd01d.webp",
"img/produtos/camiseta-reign-in-hell-3.webp": "/img/recorte/b9d226f964.webp",
"img/produtos/camiseta-the-weight-of-lies-1.webp": "/img/recorte/e28c6cf812.webp",
"img/produtos/camiseta-through-bad-eyes-1.webp": "/img/recorte/26c4a34566.webp",
"img/produtos/moletom-oversized-blooming-where-nothing-survives-1.webp": "/img/recorte/866f58d808.webp",
"img/produtos/moletom-oversized-my-birth-was-an-error-1.webp": "/img/recorte/d68c249605.webp"
};
