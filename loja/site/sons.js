/* Sons da Paranoia. Sem dependências. Uso no HTML:
     <button data-som="tecla">          toca ao clicar
     <input data-som-digitar>           toca ao digitar
     <button data-som-mudo>             liga e desliga os sons
   Uso no código: window.Sons.toca('aviso') ou window.Sons.toca('pedido') */
(() => {
  if (typeof window === 'undefined' || window.Sons) return;
  const AVISO = 'a';        // a = Desce, b = Sobe, c = Grave
  const VOLUME = 0.7;       // 0 a 1
  const PASTA = 'sons/';    // onde ficam os arquivos .wav (relativo à página; a loja é uma página só, na raiz)
  const ARQ = {
    tecla: 'tecla', apagar: 'tecla-apagar', espaco: 'tecla-espaco',
    aviso: 'aviso-' + AVISO, pedido: 'pedido-' + AVISO,
  };
  const dados = {}, prontos = {};
  let ctx, saida, ultima = 0, mudo = false;
  try { mudo = localStorage.getItem('sons-mudo') === '1'; } catch {}

  const baixa = n => dados[n] ||= fetch(PASTA + ARQ[n] + '.wav').then(r => {
    if (!r.ok) throw new Error('Som não encontrado: ' + r.url);
    return r.arrayBuffer();
  });
  function liga() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC({ latencyHint: 'interactive' });
      saida = ctx.createGain();
      saida.gain.value = VOLUME ** 2 * 1.8;
      saida.connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return true;
  }
  const carrega = n => prontos[n] ||= baixa(n).then(a => new Promise((ok, erro) => ctx.decodeAudioData(a.slice(0), ok, erro)));

  function toca(nome, ganho = 1, ritmo = 1) {
    if (mudo || !ARQ[nome] || !liga()) return;
    const pedido = performance.now();
    Promise.all([carrega(nome), ctx.resume()]).then(([som]) => {
      if (mudo || performance.now() - pedido > 600) return; // atrasado: melhor não tocar
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = som; s.playbackRate.value = ritmo; g.gain.value = ganho;
      s.connect(g); g.connect(saida); s.start();
    }).catch(() => {}); // som nunca pode atrapalhar a loja
  }
  function pintaMudo() {
    document.querySelectorAll('[data-som-mudo]').forEach(b => {
      b.setAttribute('aria-pressed', String(mudo));
      b.setAttribute('aria-label', mudo ? 'Ligar sons' : 'Desligar sons');
    });
  }
  function defineMudo(v) {
    mudo = v;
    try { localStorage.setItem('sons-mudo', v ? '1' : '0'); } catch {}
    pintaMudo();
  }

  document.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest('[data-som-mudo]')) { defineMudo(!mudo); toca('tecla'); return; }
    const b = e.target.closest('[data-som]');
    if (b) toca(b.dataset.som);
  }, true);
  document.addEventListener('input', e => {
    if (!(e.target instanceof Element) || !e.target.matches('[data-som-digitar]')) return;
    if (e.target.type === 'password') return;
    const agora = performance.now(), g = agora - ultima < 130 ? 0.8 : 1;
    ultima = agora;
    toca(/^delete/.test(e.inputType || '') ? 'apagar' : e.data === ' ' ? 'espaco' : 'tecla', g, 0.985 + Math.random() * 0.03);
  }, true);
  const inicia = () => {
    pintaMudo();
    (window.requestIdleCallback || (f => setTimeout(f, 800)))(() => Object.keys(ARQ).forEach(n => baixa(n).catch(() => { delete dados[n]; })));
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', inicia) : inicia();

  window.Sons = { toca, defineMudo, estaMudo: () => mudo };
})();
