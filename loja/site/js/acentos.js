// Acentos sobre a CS Modula Stamp (versão demo, só A-Z sem acento).
// AJUSTE PROVISÓRIO DA PRÉVIA: não mexe no arquivo da fonte. A letra base sai
// na Modula e o acento é desenhado por cima com CSS (.ac::after).
// A solução definitiva é a licença completa da fonte, que já traz os acentos:
// com ela, basta apagar este arquivo e a chamada em loja.js.
const MARCAS = { '́': '´', '̀': '`', '̂': 'ˆ', '̃': '˜', '̈': '¨', '̧': '¸' };
const TEM_ACENTO = /[À-ÖØ-öø-ÿ]/;

function usaMarca(el) {
  return el && getComputedStyle(el).fontFamily.includes('Modula');
}

function trocarTexto(no) {
  const texto = no.nodeValue;
  if (!TEM_ACENTO.test(texto) || !usaMarca(no.parentElement)) return;
  const frag = document.createDocumentFragment();
  for (const ch of texto) {
    const nfd = ch.normalize('NFD');
    const marca = nfd.length === 2 && MARCAS[nfd[1]];
    if (!marca) { frag.append(ch); continue; }
    const s = document.createElement('x-ac');
    s.className = nfd[1] === '̧' ? 'ac ac-baixo' : 'ac';
    s.dataset.ac = marca;
    s.textContent = nfd[0];
    frag.append(s);
  }
  const pai = no.parentElement;
  if (!pai.hasAttribute('aria-label') && !pai.closest('a, button')) pai.setAttribute('aria-label', pai.textContent);
  no.replaceWith(frag);
}

export function acentuar(raiz = document.body) {
  const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nos = [];
  while (andar.nextNode()) if (TEM_ACENTO.test(andar.currentNode.nodeValue)) nos.push(andar.currentNode);
  nos.forEach(trocarTexto);
}

export function vigiarAcentos() {
  const aplicar = () => acentuar();
  (document.fonts?.ready || Promise.resolve()).then(aplicar);
  new MutationObserver(muds => {
    for (const m of muds) for (const n of m.addedNodes) {
      if (n.nodeType === 1) acentuar(n);
      else if (n.nodeType === 3) trocarTexto(n);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
