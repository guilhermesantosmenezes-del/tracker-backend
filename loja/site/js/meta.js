// Pixel da Meta (Facebook e Instagram), pixel "Paranoia".
// Eventos: PageView (cada página), ViewContent (página da peça), AddToCart, InitiateCheckout,
// AddPaymentInfo (pedido criado, indo pagar) e Purchase (só com pagamento aprovado, inclusive Pix).
// O Purchase também sai do servidor pela API de Conversões com o mesmo eventID ("compra-<número>"),
// e a Meta junta os dois sem contar duas vezes.
const PIXEL_ID = '1162506099928405';
let ligado = false;

export function iniciarMeta(permitido) {
  if (!permitido || ligado) return;
  ligado = true;
  /* eslint-disable */
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  window.fbq('init', PIXEL_ID);
}

// Quem tocou em "Não contar minhas visitas" na página de privacidade.
export function desligarMeta() {
  if (ligado) window.fbq('consent', 'revoke');
  ligado = false;
}

export function metaEvento(nome, dados, idEvento) {
  if (!ligado) return;
  try {
    if (idEvento) window.fbq('track', nome, dados || {}, { eventID: idEvento });
    else window.fbq('track', nome, dados || {});
  } catch { /* o Pixel nunca pode quebrar a loja */ }
}

// Purchase: uma vez por pedido neste navegador.
export function metaCompra(numero, dados) {
  if (!ligado || !numero) return;
  const chave = `paranoia-meta-compra-${numero}`;
  try { if (localStorage.getItem(chave)) return; localStorage.setItem(chave, '1'); } catch { /* modo privado */ }
  metaEvento('Purchase', dados, `compra-${numero}`);
}

// Cookies do Pixel, mandados no checkout para o servidor repetir na API de Conversões.
export function cookiesMeta() {
  const ler = (nome) => (document.cookie.match(new RegExp(`(?:^|; )${nome}=([^;]*)`)) || [])[1] || '';
  let fbc = ler('_fbc');
  const clique = new URLSearchParams(location.search).get('fbclid');
  if (!fbc && clique) fbc = `fb.1.${Date.now()}.${clique}`;
  return { fbp: ler('_fbp'), fbc, url: location.href.slice(0, 500) };
}
