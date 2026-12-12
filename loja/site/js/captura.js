// Captura de e-mail: popup pequeno no computador, barrinha no rodapé do celular.
// Aparece uma vez por visitante (localStorage) e nunca no carrinho, checkout, admin ou na Europe Collection.
// O e-mail vai para POST /api/inscricao com o consentimento. Sem servidor, mostra o cupom sem gravar nada.

const API = (window.LOJA_API || '').replace(/\/$/, '');
const CHAVE = 'paranoia-captura-v1';
const ESPERA_MS = 20000;
const ROLAGEM_CELULAR = 500;

// Oferta escolhida pelo Guilherme: 10% na primeira compra.
const OFERTA = {
  id: 'primeira-compra',
  titulo: '10% na primeira compra',
  barra: '10% off na primeira compra',
  texto: 'Deixe seu e-mail e receba o cupom na hora. Vale uma vez, em compras no Brasil.',
  botao: 'Receber cupom',
  cupomDemo: 'BEMVINDO10',
};
const CONSENTIMENTO = 'Aceito receber e-mails da PARANOIA com ofertas e lançamentos. Posso cancelar quando quiser.';

const jaViu = () => { try { return !!localStorage.getItem(CHAVE); } catch { return true; } };
const marcar = (estado) => { try { localStorage.setItem(CHAVE, JSON.stringify({ estado, em: new Date().toISOString() })); } catch { /* modo privado */ } };
const rotaBloqueada = () => /^#\/(carrinho|checkout|obrigado|admin|eu-collection)/.test(location.hash)
  || document.querySelector('meta[name="robots"][content*="noindex"]');
const ehCelular = () => matchMedia('(max-width: 860px), (pointer: coarse)').matches;

let aberto = false;

function formulario(origem) {
  return `
    <form class="captura-form" novalidate>
      <label class="captura-campo"><span class="sr">E-mail</span>
        <input type="email" name="email" placeholder="seu@email.com" autocomplete="email" inputmode="email" required></label>
      <label class="captura-aceite"><input type="checkbox" name="aceite"> <span>${CONSENTIMENTO}</span></label>
      <p class="captura-erro" role="alert" hidden></p>
      <button type="submit" class="botao">${OFERTA.botao}</button>
      <input type="hidden" name="origem" value="${origem}">
    </form>`;
}

function sucesso(cupom) {
  return cupom
    ? `<p class="captura-ok">Pronto. Seu cupom:</p>
       <button type="button" class="captura-cupom" data-copiar="${cupom}">${cupom}<small>toque para copiar</small></button>
       <p class="captura-nota">Use no checkout. Vale uma vez.</p>`
    : '<p class="captura-ok">Pronto. Você vai saber do próximo drop antes de todo mundo.</p>';
}

async function enviar(form, caixa) {
  const erro = form.querySelector('.captura-erro');
  const email = form.email.value.trim();
  erro.hidden = true;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { erro.textContent = 'Digite um e-mail válido.'; erro.hidden = false; form.email.focus(); return; }
  if (!form.aceite.checked) { erro.textContent = 'Marque a caixa para aceitar receber os e-mails.'; erro.hidden = false; return; }
  const botao = form.querySelector('button[type="submit"]');
  botao.disabled = true;
  botao.textContent = 'Enviando...';
  try {
    let cupom = OFERTA.id === 'primeira-compra' ? OFERTA.cupomDemo : null;
    if (API) {
      const r = await fetch(`${API}/api/inscricao`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, oferta: OFERTA.id, consentimento: true, texto_consentimento: CONSENTIMENTO, origem: form.origem.value, pagina: location.hash || '#/' }),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dados.erro || 'Não deu para salvar agora. Tente de novo.');
      cupom = dados.cupom || null;
      if (!cupom && dados.aviso) throw Object.assign(new Error(dados.aviso), { final: true });
    }
    marcar('inscrito');
    if (cupom) { try { localStorage.setItem('paranoia-cupom', cupom); } catch { /* modo privado */ } }
    caixa.querySelector('.captura-corpo').innerHTML = sucesso(cupom);
    const copiar = caixa.querySelector('[data-copiar]');
    if (copiar) copiar.addEventListener('click', () => { navigator.clipboard?.writeText(copiar.dataset.copiar); copiar.querySelector('small').textContent = 'copiado'; });
  } catch (e) {
    if (e.final) { marcar('inscrito'); caixa.querySelector('.captura-corpo').innerHTML = `<p class="captura-ok">${e.message} Seu e-mail continua cadastrado.</p>`; return; }
    erro.textContent = e.message;
    erro.hidden = false;
    botao.disabled = false;
    botao.textContent = OFERTA.botao;
  }
}

function fechar(caixa) {
  caixa.classList.remove('visivel');
  document.body.classList.remove('com-barra');
  setTimeout(() => caixa.remove(), 250);
  document.removeEventListener('keydown', caixa._esc);
  window.removeEventListener('hashchange', caixa._rota);
}

function montar(html, classe) {
  const caixa = document.createElement('aside');
  caixa.className = `captura ${classe}`;
  caixa.setAttribute('aria-label', OFERTA.titulo);
  caixa.innerHTML = html;
  document.body.append(caixa);
  caixa.querySelectorAll('.captura-fechar').forEach((b) => b.addEventListener('click', () => fechar(caixa)));
  caixa.addEventListener('submit', (ev) => { ev.preventDefault(); enviar(ev.target, caixa); });
  caixa._esc = (ev) => { if (ev.key === 'Escape') fechar(caixa); };
  document.addEventListener('keydown', caixa._esc);
  // Foi para o carrinho, checkout ou produto (que tem a barra de compra): sai da frente.
  // O cupom já ficou guardado e entra sozinho no checkout.
  caixa._rota = () => {
    if (rotaBloqueada()) { fechar(caixa); return; }
    const naBarraDeCompra = classe === 'captura-barra' && location.hash.startsWith('#/p/');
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
  marcar('visto');
  montar(`
    <button type="button" class="captura-fechar" aria-label="Fechar">×</button>
    <div class="captura-corpo">
      <h2>${OFERTA.titulo}</h2>
      <p class="captura-texto">${OFERTA.texto}</p>
      ${formulario('popup')}
    </div>`, 'captura-popup');
}

function mostrarBarra() {
  if (aberto || jaViu() || rotaBloqueada()) return;
  aberto = true;
  marcar('visto');
  const caixa = montar(`
    <div class="captura-linha">
      <button type="button" class="captura-abrir">${OFERTA.barra}<span>Quero</span></button>
      <button type="button" class="captura-fechar" aria-label="Fechar">×</button>
    </div>
    <div class="captura-corpo" hidden>
      <p class="captura-texto">${OFERTA.texto}</p>
      ${formulario('barra')}
    </div>`, 'captura-barra');
  document.body.classList.add('com-barra');
  caixa.querySelector('.captura-abrir').addEventListener('click', () => {
    caixa.classList.add('expandida');
    caixa.querySelector('.captura-corpo').hidden = false;
    caixa.querySelector('input[type="email"]').focus();
  });
}

export function iniciarCaptura() {
  if (jaViu()) return;
  if (ehCelular()) {
    const aoRolar = () => {
      if (window.scrollY < ROLAGEM_CELULAR || rotaBloqueada() || location.hash.startsWith('#/p/')) return; // no produto já há a barra de compra
      window.removeEventListener('scroll', aoRolar);
      mostrarBarra();
    };
    window.addEventListener('scroll', aoRolar, { passive: true });
    return;
  }
  const inicio = Date.now();
  const timer = setTimeout(mostrarPopup, ESPERA_MS);
  // intenção de sair: o mouse sobe para fora da janela (depois de alguns segundos na página)
  document.addEventListener('mouseout', function saida(ev) {
    if (ev.relatedTarget || ev.clientY > 0 || Date.now() - inicio < 5000) return;
    document.removeEventListener('mouseout', saida);
    clearTimeout(timer);
    mostrarPopup();
  });
}
