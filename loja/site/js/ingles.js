// Europe Collection em inglês.
// A loja é escrita em português. Nas páginas da Europe Collection (a coleção, as peças dela e o
// carrinho / checkout / confirmação quando o carrinho tem peça de lá), este módulo troca os textos
// da tela pelo inglês. Quem preferir pode voltar ao português no botão EN / PT.
// Funciona trocando o texto já desenhado (e o que aparece depois, como o frete), pelo dicionário abaixo.

const CHAVE = 'paranoia-idioma';
let ativo = false;
const originais = new Map(); // nó de texto ou [elemento, atributo] → texto em português

export const idiomaEscolhido = () => { try { return localStorage.getItem(CHAVE) || 'en'; } catch { return 'en'; } };
export function escolherIdioma(idioma) { try { localStorage.setItem(CHAVE, idioma); } catch { /* modo privado */ } }

const DIC = {
  'Seu carrinho tem peças da loja do Brasil. A Europe Collection é vendida separadamente: finalize ou esvazie o carrinho antes.': 'Your cart has items from the Brazil shop. The Europe Collection is sold separately: check out or empty that cart first.',
  'A Europe Collection e a loja do Brasil são compradas separadamente. Remova as peças de uma das duas para continuar.': 'The Europe Collection and the Brazil shop are checked out separately. Remove the items from one of them to continue.',
  'A Europe Collection e a loja do Brasil são compradas separadamente.': 'The Europe Collection and the Brazil shop are checked out separately.',
  '· 11% off levando 3 camisetas · Feita em Minas': '· Prices in euro · Ships within Europe',
  'Feita sob encomenda': 'Made to order',
  'produzida depois do pagamento': 'made after you pay',
  'Enviada da Europa': 'Ships from Europe',
  'sem taxa de importação': 'no import fees',
  'A gente conta as visitas para melhorar a loja: só as páginas vistas e o tempo em cada uma, com um número anônimo. Sem nome, e-mail ou IP.': 'We count visits to improve the shop: only the pages seen and the time on each, with an anonymous number. No name, email or IP.',
  'Saiba mais': 'Learn more',
  'Não contar': "Don't count",
  '· 11% off levando 3 camisetas · Enviamos para o exterior': '· Prices in euro · Ships within Europe',
  // Erros do servidor
  'A lista de espera desta peça está cheia. Fale com a gente no WhatsApp.': 'The waiting list for this item is full. Message us on WhatsApp.',
  'A senha precisa ter pelo menos 8 caracteres.': 'The password needs at least 8 characters.',
  'As contas ainda não estão ligadas na loja.': 'Accounts are not available yet.',
  'CEP inválido.': 'Invalid postcode.',
  'CEP inválido. Use 8 números.': 'Invalid postcode.',
  'Carrinho salvo ainda não está ligado.': 'Saved cart is not available yet.',
  'Carrinho vazio.': 'Your cart is empty.',
  'Confira o e-mail.': 'Check the email address.',
  'Conta não encontrada.': 'Account not found.',
  'Digite seu e-mail no passo 1 para usar o cupom.': 'Enter your email in step 1 to use the coupon.',
  'E-mail inválido.': 'Invalid email.',
  'E-mail ou senha errados.': 'Wrong email or password.',
  'Entre de novo na sua conta.': 'Sign in to your account again.',
  'Essa opção já está disponível. É só comprar.': 'This option is already available. You can buy it now.',
  'Este carrinho já expirou.': 'This cart has expired.',
  'Este pedido já foi pago ou cancelado.': 'This order was already paid or cancelled.',
  'Este pedido é para pagar com Pix.': 'This order is set to be paid with Pix.',
  'Este pedido é para pagar com boleto.': 'This order is set to be paid with boleto.',
  'Este pedido é para pagar com cartão.': 'This order is set to be paid by card.',
  'Informe seu nome.': 'Enter your name.',
  'Já existe uma conta com esse e-mail. Entre com a sua senha.': 'There is already an account with this email. Sign in with your password.',
  'Marque que aceita receber o aviso por e-mail.': 'Tick the box to get the email.',
  'Não achamos esse CEP. Confira os números.': 'We could not find this postcode. Check it and try again.',
  'Não há entrega disponível para esse CEP.': 'No delivery available for this postcode.',
  'O Mercado Pago não aceitou o pagamento. Confira os dados e tente de novo.': 'The payment was declined. Check the details and try again.',
  'O aviso de estoque ainda não está ligado.': 'Stock alerts are not available yet.',
  'O pagamento ainda não está ligado na loja.': 'Payments are not available yet.',
  'Pagamento PayPal inválido.': 'Invalid PayPal payment.',
  'Pagamento inválido.': 'Invalid payment.',
  'Pedido mal formatado.': 'Invalid order.',
  'Pedido não encontrado.': 'Order not found.',
  'Peça não encontrada.': 'Item not found.',
  'Preencha seus dados.': 'Fill in your details.',
  'Produto não encontrado.': 'Product not found.',
  'Quantidade inválida.': 'Invalid quantity.',
  'Senha errada.': 'Wrong password.',
  // Navegação e cabeçalho
  'Loja': 'Shop', 'Carrinho': 'Cart', 'Entrar': 'Sign in', 'Sobre': 'About', 'Trocas e envio': 'Returns and shipping',
  'Início': 'Home', 'Camisetas': 'T-shirts', 'Moletons': 'Hoodies', 'Manga longa': 'Long sleeve', 'Acessórios': 'Accessories',
  'Europe Collection': 'Europe Collection', 'Loja separada, preços em euro': 'Separate shop, prices in euro',
  'Frete grátis acima de R$ 290': 'Made to order in Europe', 'Enviamos para o exterior': 'Shipping from inside Europe',
  'Fechar': 'Close', 'Abrir menu': 'Open menu', 'Menu': 'Menu',
  // Coleção e produto
  'Feita sob encomenda e enviada de dentro da Europa para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido. Preço em euro, sem taxa de importação. Pagamento com cartão ou PayPal.':
    'Made to order and shipped from inside Europe to Portugal, Spain, France, Germany, Denmark and the United Kingdom. Prices in euro, no import fees. Pay by card or PayPal.',
  'enviado da Europa': 'ships from Europe',
  'Preço em euro, com envio de dentro da Europa': 'Price in euro, shipped from inside Europe',
  'Adicionar ao carrinho': 'Add to cart', 'Comprar': 'Buy', 'Esgotado': 'Sold out', 'Em breve': 'Coming soon', 'Promoção': 'Sale', 'Novidade': 'New', 'esgotado': 'sold out',
  'Tamanho': 'Size', 'Cor': 'Colour', 'Modelo': 'Fit',
  'Feita sob encomenda e enviada de dentro da Europa (Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido). Não enviamos esta peça para o Brasil.':
    'Made to order and shipped from inside Europe (Portugal, Spain, France, Germany, Denmark and the United Kingdom). This item does not ship to Brazil.',
  'Complete o look': 'Complete the look', 'Ficha técnica': 'Details',
  'Dúvida no tamanho? Chama no Zap': 'Not sure about the size? Message us on WhatsApp',
  'Essa combinação esgotou. Escolha outra.': 'This combination is sold out. Choose another one.',
  'Escolha tamanho.': 'Choose a size.', 'Escolha cor.': 'Choose a colour.', 'Escolha modelo.': 'Choose a fit.',
  'Adicionado ao carrinho': 'Added to cart', 'Ver carrinho': 'View cart', 'Continuar comprando': 'Keep shopping',
  'Deixe seu e-mail e avisamos quando voltar.': 'Leave your e-mail and we will tell you when it is back.',
  'Me avise': 'Notify me', 'Digite um e-mail válido.': 'Enter a valid e-mail.',
  'Aceito receber um e-mail da PARANOIA quando esta peça voltar ao estoque.': 'I agree to receive an e-mail from PARANOIA when this item is back in stock.',
  'Marque a caixa para receber o aviso.': 'Tick the box to get the notice.',
  // Carrinho
  'Seu carrinho tem peça da Europe Collection, então os valores estão em euro e a entrega é só para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.':
    'Your cart has a Europe Collection item, so prices are in euro and delivery is only to Portugal, Spain, France, Germany, Denmark and the United Kingdom.',
  'Aumentar': 'Increase', 'Diminuir': 'Decrease', 'Remover': 'Remove', 'Subtotal': 'Subtotal', 'Frete': 'Shipping', 'Total': 'Total',
  'calculado no próximo passo': 'calculated at the next step', 'Finalizar compra': 'Checkout',
  // Checkout
  '1. Seus dados': '1. Your details', '2. Entrega': '2. Delivery', '3. Frete': '3. Shipping', '4. Pagamento': '4. Payment',
  'E-mail': 'E-mail', 'Nome completo': 'Full name', 'Celular / WhatsApp': 'Phone / WhatsApp', 'País': 'Country',
  'Código postal': 'Postcode', 'Endereço completo (rua, número, complemento)': 'Full address (street, number, flat)',
  'Cidade': 'City', 'Estado': 'Region / state', 'Privacidade': 'Privacy',
  'Se eu não terminar a compra, pode me mandar': 'If I do not finish the order, you may send me', 'um': 'one',
  'lembrete por e-mail com estas peças.': 'e-mail reminder with these items.',
  'Preencha o CEP para ver as opções.': 'Fill in the postcode to see the options.', 'Calculando frete…': 'Calculating shipping…',
  'Inclui até 5 dias úteis de produção.': 'Includes up to 5 business days of production.',
  'Cada peça é feita depois que o pagamento é confirmado, e só então vai para o envio. As datas abaixo já contam a produção.':
    'Each item is made after the payment is confirmed and only then shipped. The dates below already include production.',
  'Valores de demonstração.': 'Demo prices.', 'Grátis': 'Free', 'Mais barato': 'Cheapest', 'Mais rápido': 'Fastest',
  'Cartão ou PayPal': 'Card or PayPal', 'Cupom de desconto': 'Discount code', 'Aplicar': 'Apply',
  'Continuar para o pagamento': 'Continue to payment', 'Preparando pagamento…': 'Preparing payment…',
  'Você paga aqui mesmo, sem sair da loja. O cartão é processado pelo Mercado Pago (Brasil) ou pelo PayPal (exterior), e a loja não vê os dados dele.':
    'You pay right here, without leaving the shop. Cards are processed by PayPal and the shop never sees the card details.',
  'Alterar dados ou forma de pagamento': 'Change details or payment method',
  'Seu pedido': 'Your order', 'Este cupom vale só para compras com entrega no Brasil.': 'This code is only valid for orders delivered in Brazil.',
  'Cupom não encontrado. Confira as letras e os números.': 'Code not found. Check the letters and numbers.',
  'Informe seu nome completo.': 'Enter your full name.', 'Confira seu e-mail.': 'Check your e-mail.',
  'Preencha o endereço de entrega.': 'Fill in the delivery address.', 'Escolha uma opção de frete.': 'Choose a shipping option.',
  'A Europe Collection só é entregue em Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido. Tire essa peça do carrinho ou escolha um desses países.':
    'The Europe Collection only ships to Portugal, Spain, France, Germany, Denmark and the United Kingdom. Remove the item or choose one of these countries.',
  'A Europe Collection só é entregue em Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.':
    'The Europe Collection only ships to Portugal, Spain, France, Germany, Denmark and the United Kingdom.',
  'A Europe Collection só é enviada para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.':
    'The Europe Collection only ships to Portugal, Spain, France, Germany, Denmark and the United Kingdom.',
  'Não foi possível falar com a loja. Tente de novo.': 'Could not reach the shop. Please try again.',
  'Erro no servidor. Tente de novo em instantes.': 'Server error. Please try again in a moment.',
  'País inválido.': 'Invalid country.',
  // Países
  'Portugal': 'Portugal', 'Espanha': 'Spain', 'França': 'France', 'Alemanha': 'Germany', 'Dinamarca': 'Denmark', 'Reino Unido': 'United Kingdom',
  'Brasil': 'Brazil', 'Estados Unidos': 'United States', 'Itália': 'Italy', 'Irlanda': 'Ireland', 'Holanda': 'Netherlands', 'Países Baixos': 'Netherlands',
  'Bélgica': 'Belgium', 'Suíça': 'Switzerland', 'Áustria': 'Austria', 'Suécia': 'Sweden', 'Noruega': 'Norway', 'Finlândia': 'Finland', 'Polônia': 'Poland',
  'Canadá': 'Canada', 'México': 'Mexico', 'Argentina': 'Argentina', 'Chile': 'Chile', 'Uruguai': 'Uruguay', 'Paraguai': 'Paraguay', 'Colômbia': 'Colombia',
  'Peru': 'Peru', 'Japão': 'Japan', 'Austrália': 'Australia', 'Outro país': 'Other country',
  // Pagamento (PayPal) e confirmação
  'Pague com PayPal ou cartão': 'Pay with PayPal or card', 'Pagamento': 'Payment',
  'Simular pagamento aprovado (demonstração)': 'Simulate approved payment (demo)',
  'Aqui aparecem os botões do PayPal: pagar com a conta PayPal ou com cartão, sem sair da página.':
    'The PayPal buttons appear here: pay with a PayPal account or a card, without leaving the page.',
  'Pedido recebido': 'Order received', 'Pedido confirmado': 'Order confirmed', 'Obrigado!': 'Thank you!',
  'Voltar para a loja': 'Back to the shop', 'Ver meus pedidos': 'See my orders',
  'Alguma dúvida? Chama no WhatsApp': 'Questions? Message us on WhatsApp',
  'Pague com cartão ou PayPal': 'Pay by card or PayPal', 'Carregando…': 'Loading…',
  'Aqui aparecem os botões do PayPal: pagar com conta PayPal ou com cartão de crédito/débito, sem sair da loja. Valor em euro.':
    'The PayPal buttons appear here: pay with a PayPal account or a credit/debit card, without leaving the shop. Amount in euro.',
  'Não foi possível carregar o pagamento. Confira sua internet e tente de novo.': 'Could not load the payment. Check your connection and try again.',
  'O PayPal não está configurado. Chame no WhatsApp.': 'PayPal is not set up yet. Please message us on WhatsApp.',
  'Modo demonstração: nada foi cobrado': 'Demo mode: nothing was charged', 'Valeu.': 'Thank you.',
  'Pagamento recebido. Você vai receber um e-mail com a confirmação e, depois, o código de rastreio.':
    'Payment received. You will get a confirmation e-mail and, later, the tracking code.',
  'Recebemos seu pedido e estamos confirmando o pagamento com o PayPal.': 'We received your order and are confirming the payment with PayPal.',
  'Recebemos seu pedido. Se algo der errado com o pagamento, entramos em contato por e-mail.': 'We received your order. If anything goes wrong with the payment, we will contact you by e-mail.',
  'Crie uma conta (ou entre) com o mesmo e-mail para acompanhar este pedido:': 'Create an account (or sign in) with the same e-mail to follow this order:',
  'Minha conta': 'My account', 'Pedido recebido | PARANOIA': 'Order received | PARANOIA',
  // Rodapé
  'Pagamento seguro': 'Secure payment', 'Formas de pagamento': 'Payment methods',
};

// Textos que mudam (datas, números, nomes).
const PADROES = [
  [/^(\d+) peças?$/, (m) => `${m[1]} item${m[1] === '1' ? '' : 's'}`],
  [/^Chega até (\d\d)\/(\d\d)$/, (m) => `Arrives by ${m[1]}/${m[2]}`],
  [/^Chega entre (\d\d\/\d\d) e (\d\d\/\d\d)$/, (m) => `Arrives between ${m[1]} and ${m[2]}`],
  [/^(\d+) a (\d+) dias úteis$/, (m) => `${m[1]} to ${m[2]} business days`],
  [/^Pedido (\S+) · (.+)$/, (m) => `Order ${m[1]} · ${m[2]}`],
  [/^Pedido (\S+)$/, (m) => `Order ${m[1]}`],
  [/^Número do pedido: (\S+)$/, (m) => `Order number: ${m[1]}`],
  [/^(.+), foto (\d+)$/, (m) => `${m[1]}, photo ${m[2]}`],
  [/^Escolha tamanho, cor e modelo de (.+)\.$/, (m) => `Choose size, colour and fit for ${m[1]}.`],
  [/^(.+) esgotou\.$/, (m) => `${m[1]} is sold out.`],
  [/^Valores em euro\. (.*)$/, (m) => `Prices in euro. ${traduzir(m[1]) || m[1]}`],
  [/^Enviado de dentro da Europa, sem taxa de importação\.$/, () => 'Shipped from inside Europe, no import fees.'],
  [/^Pronto\. Quando (.+) voltar, mandamos um e-mail para (.+)\.$/, (m) => `Done. When ${m[1]} is back, we will e-mail ${m[2]}.`],
  [/^Printful (.+)$/, (m) => `Printful ${m[1]}`],
];

function traduzir(texto) {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (!limpo) return null;
  if (Object.prototype.hasOwnProperty.call(DIC, limpo)) return DIC[limpo];
  for (const [re, fn] of PADROES) { const m = limpo.match(re); if (m) return fn(m); }
  return null;
}

const ATRIBUTOS = ['placeholder', 'aria-label', 'alt', 'title'];
function traduzirNo(no) {
  if (no.nodeType === Node.TEXT_NODE) {
    if (no.parentElement?.closest('script, style, [data-sem-traducao]')) return;
    const en = traduzir(no.nodeValue);
    if (en && en !== no.nodeValue.trim()) {
      if (!originais.has(no)) originais.set(no, no.nodeValue);
      const [, antes, , depois] = no.nodeValue.match(/^(\s*)([\s\S]*?)(\s*)$/);
      no.nodeValue = `${antes}${en}${depois}`;
    }
    return;
  }
  if (no.nodeType !== Node.ELEMENT_NODE || no.matches('script, style, [data-sem-traducao]')) return;
  for (const a of ATRIBUTOS) {
    const v = no.getAttribute(a);
    const en = v && traduzir(v);
    if (en) { const k = `${a}`; if (!originais.has(no)) originais.set(no, {}); const o = originais.get(no); if (!(k in o)) o[k] = v; no.setAttribute(a, en); }
  }
  no.childNodes.forEach(traduzirNo);
}

function restaurar() {
  for (const [no, original] of originais) {
    if (no.nodeType === Node.TEXT_NODE) { if (no.isConnected) no.nodeValue = original; }
    else for (const [a, v] of Object.entries(original)) if (no.isConnected) no.setAttribute(a, v);
  }
  originais.clear();
}

let observador;
export function aplicarIdioma(europa) {
  const ingles = europa && idiomaEscolhido() === 'en';
  document.documentElement.lang = ingles ? 'en' : 'pt-BR';
  desenharBotao(europa);
  if (!ingles) { if (ativo) restaurar(); ativo = false; return; }
  ativo = true;
  traduzirNo(document.body);
  const titulo = traduzir(document.title.replace(/ \| PARANOIA$/, ''));
  if (titulo) document.title = `${titulo} | PARANOIA`;
  if (!observador) {
    observador = new MutationObserver((mudancas) => {
      if (!ativo) return;
      for (const m of mudancas) {
        if (m.type === 'characterData') traduzirNo(m.target);
        else m.addedNodes.forEach(traduzirNo);
      }
    });
    observador.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
}

// Botão EN / PT, só nas páginas da Europe Collection.
let aoTrocar = () => {};
export function quandoTrocarIdioma(fn) { aoTrocar = fn; }
function desenharBotao(europa) {
  let botao = document.getElementById('botao-idioma');
  if (!europa) { botao?.remove(); return; }
  if (!botao) {
    botao = document.createElement('div');
    botao.id = 'botao-idioma';
    botao.className = 'botao-idioma';
    botao.dataset.semTraducao = '';
    botao.setAttribute('role', 'group');
    botao.setAttribute('aria-label', 'Language / Idioma');
    botao.innerHTML = '<button type="button" data-idioma="en">EN</button><button type="button" data-idioma="pt">PT</button>';
    botao.addEventListener('click', (e) => {
      const idioma = e.target.closest('button')?.dataset.idioma;
      if (!idioma || idioma === idiomaEscolhido()) return;
      escolherIdioma(idioma);
      aoTrocar();
    });
    const menu = document.getElementById('menu-botao');
    const direita = document.querySelector('.topo-direita');
    const colocar = () => {
      if (!menu || !direita) { document.body.append(botao); return; }
      botao.classList.add('no-topo');
      if (matchMedia('(max-width: 860px)').matches) menu.after(botao);
      else direita.prepend(botao);
    };
    colocar();
    matchMedia('(max-width: 860px)').addEventListener('change', colocar);
  }
  botao.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.idioma === idiomaEscolhido())));
}

// Para conferir: textos que ficaram em português na tela.
export function textosSemTraducao() {
  const restos = new Set();
  const andar = (no) => {
    if (no.nodeType === Node.TEXT_NODE) { const t = no.nodeValue.replace(/\s+/g, ' ').trim(); if (t && /[a-zà-ú]{3}/i.test(t) && !no.parentElement?.closest('script, style, [data-sem-traducao]') && !traduzir(t) && !originais.has(no)) restos.add(t); return; }
    if (no.nodeType === Node.ELEMENT_NODE && !no.matches('script, style, [hidden]')) no.childNodes.forEach(andar);
  };
  andar(document.getElementById('conteudo') || document.body);
  return [...restos];
}
