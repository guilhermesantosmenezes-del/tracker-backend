// Transforma o texto das matérias em HTML seguro. Usado pela loja e pelo app de gestão.
// Formatação aceita (simples de digitar no celular):
//   ## Título              ### Subtítulo
//   **negrito**            *itálico*
//   [texto](https://link)  ![legenda](https://foto)  (foto sozinha na linha)
//   - item de lista        > citação
// Linha em branco separa parágrafos.

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const linkSeguro = (url) => (/^(https?:\/\/|#\/|\/|img\/)/.test(url) ? url : '#');

function emLinha(t) {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, texto, url) => {
      const destino = linkSeguro(url.replace(/&amp;/g, '&'));
      const fora = /^https?:/.test(destino);
      return `<a href="${esc(destino)}"${fora ? ' target="_blank" rel="noopener"' : ''}>${texto}</a>`;
    });
}

export function textoParaHtml(fonte) {
  const blocos = String(fonte || '').replace(/\r/g, '').split(/\n{2,}/);
  return blocos.map((bloco) => {
    const b = bloco.trim();
    if (!b) return '';
    const foto = b.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (foto) return `<figure><img src="${esc(linkSeguro(foto[2]))}" alt="${esc(foto[1])}" loading="lazy">${foto[1] ? `<figcaption>${esc(foto[1])}</figcaption>` : ''}</figure>`;
    if (b.startsWith('### ')) return `<h3>${emLinha(b.slice(4))}</h3>`;
    if (b.startsWith('## ')) return `<h2>${emLinha(b.slice(3))}</h2>`;
    const linhas = b.split('\n');
    if (linhas.every((l) => /^[-•] /.test(l))) return `<ul>${linhas.map((l) => `<li>${emLinha(l.slice(2))}</li>`).join('')}</ul>`;
    if (linhas.every((l) => l.startsWith('> '))) return `<blockquote>${linhas.map((l) => emLinha(l.slice(2))).join('<br>')}</blockquote>`;
    return `<p>${linhas.map(emLinha).join('<br>')}</p>`;
  }).join('\n');
}

export function dataPorExtenso(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!a) return '';
  return new Date(Date.UTC(a, m - 1, d, 12)).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
