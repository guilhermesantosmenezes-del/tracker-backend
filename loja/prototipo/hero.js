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
