// Popup do cupom PARANOIA666 (10%), pedido do Guilherme em 2026-12-13.
// Computador: caixinha pequena no canto, depois de alguns segundos ou quando o mouse sai da janela.
// Celular: barrinha no rodapé depois de rolar um pouco; tocar abre o código.
// Aparece uma vez por visitante (fechou ou copiou, não volta) e nunca no carrinho, checkout, admin ou Europe Collection.
// Copiar o código também o guarda em 'paranoia-cupom', que o checkout preenche sozinho.

const CHAVE = 'paranoia-popup-cupom-v1';
const ESPERA_MS = 8000;
const ROLAGEM_CELULAR = 500;
const CUPOM = 'PARANOIA666';
const OFERTA = {
  titulo: '10% de desconto',
  barra: '10% off com o cupom',
  texto: 'Use o cupom no checkout. Vale uma vez por e-mail, em compras no Brasil.',
};

const jaViu = () => { try { return !!localStorage.getItem(CHAVE); } catch { return true; } };
const marcar = (estado) => { try { localStorage.setItem(CHAVE, JSON.stringify({ estado, em: new Date().toISOString() })); } catch { /* modo privado */ } };
const rotaDaPagina = () => location.hash || `#${location.pathname}`; // /p/<id> sem # também é página de peça
const rotaBloqueada = () => /^#\/(carrinho|checkout|obrigado|admin|eu-collection)/.test(rotaDaPagina())
  || document.querySelector('meta[name="robots"][content*="noindex"]')
  || new URLSearchParams(location.search).has('previa');
const ehCelular = () => matchMedia('(max-width: 860px), (pointer: coarse)').matches;

let aberto = false;

const corpoCupom = () => `
  <p class="captura-texto">${OFERTA.texto}</p>
  <button type="button" class="captura-cupom" data-copiar="${CUPOM}">${CUPOM}<small>toque para copiar</small></button>`;

function ligarCopiar(caixa) {
  const b = caixa.querySelector('[data-copiar]');
  b.addEventListener('click', async () => {
    try { await navigator.clipboard?.writeText(CUPOM); } catch { /* sem permissão: o código continua à vista */ }
    try { localStorage.setItem('paranoia-cupom', CUPOM); } catch { /* modo privado */ }
    marcar('copiou');
    b.querySelector('small').textContent = 'copiado, já vai preenchido no checkout';
  });
}

function fechar(caixa) {
  marcar('fechou');
  caixa.classList.remove('visivel');
  document.body.classList.remove('com-barra');
  setTimeout(() => caixa.remove(), 250);
  document.removeEventListener('keydown', caixa._esc);
  window.removeEventListener('hashchange', caixa._rota);
}

function montar(html, classe) {
  const caixa = document.createElement('aside');
  caixa.className = `captura ${classe}`;
  caixa.setAttribute('aria-label', `${OFERTA.titulo} com o cupom ${CUPOM}`);
  caixa.innerHTML = html;
  document.body.append(caixa);
  caixa.querySelectorAll('.captura-fechar').forEach((b) => b.addEventListener('click', () => fechar(caixa)));
  ligarCopiar(caixa);
  caixa._esc = (ev) => { if (ev.key === 'Escape') fechar(caixa); };
  document.addEventListener('keydown', caixa._esc);
  // Foi para o carrinho ou checkout: sai da frente. Na página do produto (barra de compra) a barrinha se esconde.
  caixa._rota = () => {
    if (rotaBloqueada()) { caixa.remove(); document.body.classList.remove('com-barra'); return; }
    const naBarraDeCompra = classe === 'captura-barra' && rotaDaPagina().startsWith('#/p/');
    caixa.hidden = naBarraDeCompra;
    document.body.classList.toggle('com-barra', classe === 'captura-barra' && !naBarraDeCompra);
  };
  window.addEventListener('hashchange', caixa._rota);
  requestAnimationFrame(() => caixa.classList.add('visivel'));
  return caixa;
}

function mostrarPopup() {
  if (aberto || jaViu() || rotaBloqueada()) return;
  aberto = true;
  montar(`
    <button type="button" class="captura-fechar" aria-label="Fechar">×</button>
    <div class="captura-corpo">
      <h2>${OFERTA.titulo}</h2>
      ${corpoCupom()}
    </div>`, 'captura-popup');
}

function mostrarBarra() {
  if (aberto || jaViu() || rotaBloqueada()) return;
  aberto = true;
  const caixa = montar(`
    <div class="captura-linha">
      <button type="button" class="captura-abrir">${OFERTA.barra}<span>${CUPOM}</span></button>
      <button type="button" class="captura-fechar" aria-label="Fechar">×</button>
    </div>
    <div class="captura-corpo" hidden>${corpoCupom()}</div>`, 'captura-barra');
  document.body.classList.add('com-barra');
  caixa.querySelector('.captura-abrir').addEventListener('click', () => {
    caixa.classList.add('expandida');
    caixa.querySelector('.captura-corpo').hidden = false;
  });
}

export function iniciarCaptura() {
  if (jaViu()) return;
  if (ehCelular()) {
    const aoRolar = () => {
      if (window.scrollY < ROLAGEM_CELULAR || rotaBloqueada() || rotaDaPagina().startsWith('#/p/')) return;
      window.removeEventListener('scroll', aoRolar);
      mostrarBarra();
    };
    window.addEventListener('scroll', aoRolar, { passive: true });
    return;
  }
  const inicio = Date.now();
  const timer = setTimeout(mostrarPopup, ESPERA_MS);
  document.addEventListener('mouseout', function saida(ev) {
    if (ev.relatedTarget || ev.clientY > 0 || Date.now() - inicio < 3000) return;
    document.removeEventListener('mouseout', saida);
    clearTimeout(timer);
    mostrarPopup();
  });
}
