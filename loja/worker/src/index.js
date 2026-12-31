// Servidor da loja Paranoia (Cloudflare Workers, plano gratuito).
// Faz só o que não pode ficar no navegador:
//   POST /api/frete            calcula o frete (Melhor Envio no Brasil, tabela no exterior)
//   POST /api/cupom            confere o cupom de boas-vindas para o e-mail (antes do checkout)
//   POST /api/checkout         confere preços e frete e cria o pagamento
//                              (Mercado Pago no Brasil: Pix, cartão, boleto; PayPal no exterior, em dólar ou euro)
//   POST /api/paypal/capturar  confirma o pagamento PayPal quando o cliente volta
//   POST /api/webhook/mercadopago  aviso do Mercado Pago quando um pagamento muda
//   GET  /api/admin/pedidos    lista de pedidos (precisa da senha ADMIN_SENHA)
//   /api/painel/..., /api/catalogo, /api/materias, /api/img, /api/visita
//   /api/conta/...             conta do cliente (ver src/clientes.js)
//                              app de gestão da loja (ver src/painel.js)
//
// Sem as chaves configuradas, tudo roda em "modo demonstração": frete por tabela
// e nenhum pagamento de verdade.

import { avisarCliente, enviarEmail, LOGO_EMAIL, CNPJ, ENDERECO } from './emails.js';
import tabelaFrete from '../../site/frete-tabela.json' with { type: 'json' };
import {
  limparCep, freteBrasilTabela, freteInternacionalTabela, arredondar, comRetirada,
  calcularCarrinho, aplicarFreteGratis, moedaDoPais, acharVariante, temGramatura, comPromocao,
  ehDaEuropa, freteEuropaTabela, somarEnvioDoBrasil,
} from '../../site/js/frete-calc.js';
import { ErroCliente, json } from './comum.js';
import { catalogoAtual, rotaPainel, baixarEstoque } from './painel.js';
import { comGuardado } from './guardado.js';
import { rotaConta, indexarPedidoDoEmail } from './clientes.js';
import { statusDoWhatsApp } from './whatsapp.js';
import { rotaCarrinho, esquecerCarrinho, lembrarCarrinhos } from './carrinhos.js';
import { rotaInscricao, conferirCupom, marcarCupomUsado } from './inscricoes.js';
import { rotaAvisoEstoque } from './estoque.js';
import { rotaInstagram } from './instagram.js';
import { avisarVendaNova, resumoDeVisitas } from './notificacoes.js';
import { enviarCompraMeta, rastreioDoCheckout } from './meta.js';
import { enviarParaPrintful, lerAvisoPrintful, listarProdutosPrintful } from './printful.js';

// O catálogo pode ser editado pelo app de gestão (fica no KV). Sem edição, vale o site/produtos.json.
let PRODUTOS = new Map();
let REGRAS = {};
async function usarCatalogo(env) {
  const catalogo = await catalogoAtual(env);
  PRODUTOS = new Map(catalogo.produtos.map((p) => [p.id, comPromocao(p)]));
  REGRAS = catalogo.regras;
}

export default {
  async fetch(request, envOriginal) {
    const env = comGuardado(envOriginal);
    const url = new URL(request.url);
    const cors = cabecalhosCors(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      await usarCatalogo(env);
      const doPainel = (await rotaPainel(request, url, env, cors)) || (await rotaConta(request, url, env, cors)) || (await rotaCarrinho(request, url, env, cors)) || (await rotaInscricao(request, url, env, cors)) || (await rotaAvisoEstoque(request, url, env, cors));
      if (doPainel) return doPainel;
      const rota = `${request.method} ${url.pathname}`;
      let resposta;
      if (rota === 'POST /api/frete') resposta = await rotaFrete(await lerJson(request), env);
      else if (rota === 'POST /api/cupom') resposta = await rotaCupom(await lerJson(request), env);
      else if (rota === 'POST /api/checkout') resposta = await rotaCheckout(await lerJson(request), env, request);
      else if (rota === 'POST /api/paypal/capturar') resposta = await rotaCapturarPaypal(await lerJson(request), env);
      else if (rota === 'POST /api/webhook/mercadopago') resposta = await rotaWebhookMercadoPago(request, url, env);
      else if (rota === 'POST /api/webhook/printful') resposta = await rotaWebhookPrintful(request, url, env);
      else if (rota === 'GET /api/admin/pedidos') resposta = await rotaAdminPedidos(request, env);
      else if (rota === 'GET /api/admin/printful') resposta = await rotaAdminPrintful(request, env);
      else if (rota === 'GET /api/admin/agencias') resposta = await rotaAdminAgencias(request, url, env);
      else if (rota === 'GET /api/status') resposta = statusConfiguracao(env);
      else if (rota === 'POST /api/admin/aviso-clientes') resposta = await rotaAvisoClientes(request, env);
      else if (rota === 'GET /api/status/whatsapp') resposta = await statusDoWhatsApp(env);
      else if (rota === 'GET /api/status/mercadopago') resposta = await conferirMercadoPago(env);
      else if (rota === 'GET /api/config') resposta = configuracaoPublica(env);
      else if (rota === 'POST /api/pagamento/mercadopago') resposta = await rotaPagarMercadoPago(await lerJson(request), env);
      else if (request.method === 'GET' && /^\/api\/pedido\/[A-Za-z0-9-]{4,40}\/status$/.test(url.pathname)) resposta = await statusDoPedido(url.pathname.split('/')[3], env);
      else if (rota === 'GET /api/instagram') resposta = await rotaInstagram(env);
      else return json({ erro: 'Rota não encontrada.' }, 404, cors);
      return json(resposta, 200, cors);
    } catch (erro) {
      const status = erro instanceof ErroCliente ? 400 : 500;
      if (status === 500) console.error(erro);
      return json({ erro: status === 400 ? erro.message : 'Erro no servidor. Tente de novo em instantes.' }, status, cors);
    }
  },

  // De hora em hora: lembrete de carrinho abandonado (cron no wrangler.toml).
  async scheduled(evento, envOriginal, ctx) {
    const env = comGuardado(envOriginal);
    ctx.waitUntil(usarCatalogo(env).then(() => Promise.all([lembrarCarrinhos(env), resumoDeVisitas(env)])));
  },
};

// ---------- Frete ----------

async function rotaFrete(corpo, env) {
  const itens = validarItens(corpo.itens);
  return { opcoes: await calcularFrete(corpo.destino || {}, itens, env, corpo.brinde) };
}

async function calcularFrete(destino, itens, env, brinde = '') {
  const pais = String(destino.pais || 'BR').toUpperCase();
  if (pais !== 'BR' && itens.some(ehDaEuropa)) {
    const opcoes = await freteEuropa(pais, destino, itens, env);
    return comErroCliente(() => somarEnvioDoBrasil(tabelaFrete, pais, itens, opcoes));
  }
  if (pais !== 'BR') return comErroCliente(() => freteInternacionalTabela(tabelaFrete, pais, itens));
  const cep = limparCep(destino.cep);
  if (cep.length !== 8) throw new ErroCliente('CEP inválido. Use 8 números.');
  const opcoes = env.MELHOR_ENVIO_TOKEN ? await freteMelhorEnvio(cep, itens, env) : freteBrasilTabela(tabelaFrete, cep, itens);
  const { totalProdutos } = calcularCarrinho(REGRAS, itens, { moeda: 'BRL', brinde });
  return comRetirada(aplicarFreteGratis(REGRAS, opcoes, totalProdutos, 'BR'), cep);
}

// Europe Collection: preço real da Printful (POST /shipping/rates), em euro.
// Cada variação é achada pelo id dela na Printful (printful_id) ou, na falta dele,
// pelo id externo, que é o mesmo da Nuvemshop quando a loja Printful está ligada a ela.
async function freteEuropa(pais, destino, itens, env) {
  if (!PAISES_EUROPA.includes(pais)) throw new ErroCliente('A Europe Collection só é enviada para Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.');
  if (!env.PRINTFUL_TOKEN) return freteEuropaTabela(tabelaFrete, pais, itens);
  try {
    const resposta = await fetch('https://api.printful.com/shipping/rates', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.PRINTFUL_TOKEN}`,
        ...(env.PRINTFUL_LOJA_ID ? { 'X-PF-Store-Id': env.PRINTFUL_LOJA_ID } : {}),
      },
      body: JSON.stringify({
        recipient: { country_code: pais, ...(destino.cep ? { zip: String(destino.cep).slice(0, 12) } : {}) },
        items: itens.filter(ehDaEuropa).map(({ variante, qtd }) => (variante.printful_id
          ? { variant_id: Number(variante.printful_id), quantity: qtd }
          : { external_variant_id: String(variante.id), quantity: qtd })),
        currency: 'EUR',
        locale: 'en_US',
      }),
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok || !Array.isArray(dados.result) || !dados.result.length) throw new Error(`Printful ${resposta.status}: ${JSON.stringify(dados).slice(0, 300)}`);
    return dados.result
      .filter((r) => r.currency === 'EUR' && Number(r.rate) > 0)
      .map((r) => ({
        id: `pf-${r.id}`,
        // "Flat Rate (Estimated delivery: ...)" vira só "Printful Flat Rate".
        nome: `Printful ${String(r.name || r.id).replace(/\s*\(.*$/, '').trim()}`,
        preco: arredondar(Number(r.rate)),
        moeda: 'EUR',
        prazo: r.minDeliveryDays ? `${r.minDeliveryDays} a ${r.maxDeliveryDays} dias úteis` : 'prazo informado no e-mail',
      }))
      .sort((a, b) => a.preco - b.preco);
  } catch (erro) {
    // Sem resposta da Printful, a venda não para: usa a tabela aproximada.
    console.error('Frete Printful falhou, usando a tabela', erro.message);
    if (env.PEDIDOS) await env.PEDIDOS.put('printful:ultimo-erro', JSON.stringify({ em: new Date().toISOString(), pais, itens: itens.filter(ehDaEuropa).map((i) => i.produto.id), erro: erro.message }), { expirationTtl: 60 * 60 * 24 * 30 });
    return freteEuropaTabela(tabelaFrete, pais, itens);
  }
}

async function freteMelhorEnvio(cep, itens, env) {
  const base = env.MELHOR_ENVIO_SANDBOX === 'sim' ? 'https://sandbox.melhorenvio.com.br' : 'https://melhorenvio.com.br';
  const resposta = await fetch(`${base}/api/v2/me/shipment/calculate`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.MELHOR_ENVIO_TOKEN}`,
      // O Melhor Envio pede um nome de aplicação e um e-mail de contato aqui.
      'User-Agent': `Loja Paranoia (${env.CONTATO_EMAIL || 'contato@suaparanoia.com.br'})`,
    },
    body: JSON.stringify({
      from: { postal_code: limparCep(env.CEP_ORIGEM) },
      to: { postal_code: cep },
      products: itens.map(({ produto, variante, qtd }) => ({
        id: variante.id,
        width: produto.caixa_cm.largura,
        height: produto.caixa_cm.altura,
        length: produto.caixa_cm.comprimento,
        weight: produto.peso_kg,
        insurance_value: variante.preco,
        quantity: qtd,
      })),
      options: { receipt: false, own_hand: false },
    }),
  });
  if (!resposta.ok) {
    const texto = await resposta.text();
    console.error('Melhor Envio respondeu', resposta.status, texto);
    if (env.PEDIDOS) await env.PEDIDOS.put('melhorenvio:ultimo-erro', JSON.stringify({ em: new Date().toISOString(), base, status: resposta.status, resposta: texto.slice(0, 500) }), { expirationTtl: 60 * 60 * 24 * 30 });
    if (resposta.status === 422) throw new ErroCliente('Não achamos esse CEP. Confira os números.');
    // Melhor Envio fora do ar: a venda não para, vale a tabela aproximada.
    return freteBrasilTabela(tabelaFrete, cep, itens);
  }
  const servicos = await resposta.json();
  // Só os serviços que podem ser postados na cidade da loja (FRETE_SERVICOS, ids do Melhor Envio).
  const permitidos = String(env.FRETE_SERVICOS || '').split(',').map((t) => t.trim()).filter(Boolean);
  const opcoes = servicos
    .filter((s) => !s.error && s.price)
    .filter((s) => !permitidos.length || permitidos.includes(String(s.id)))
    .map((s) => ({
      id: `me-${s.id}`,
      // "Jadlog .Package", "Correios PAC", "Loggi Express": transportadora primeiro, sem repetir o nome.
      nome: (!s.company?.name || s.name.toLowerCase().includes(s.company.name.toLowerCase()) ? s.name : `${s.company.name} ${s.name}`).replace(/^JeT\b/, 'J&T'),
      preco: arredondar(Number(s.custom_price || s.price)),
      dias: Number(s.custom_delivery_time || s.delivery_time),
    }))
    .sort((a, b) => a.preco - b.preco || a.dias - b.dias);
  if (!opcoes.length) throw new ErroCliente('Não há entrega disponível para esse CEP.');
  return opcoes;
}

// ---------- Checkout ----------

// Países para onde o fornecedor da Europe Collection entrega.
const PAISES_EUROPA = ['DE', 'DK', 'ES', 'FR', 'GB', 'PT'];

// Confere o cupom quando o cliente toca em "Aplicar", para não mostrar um desconto que o checkout vai recusar.
async function rotaCupom(corpo, env) {
  const email = String(corpo.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroCliente('Digite seu e-mail no passo 1 para usar o cupom.');
  const regra = await conferirCupom(env, corpo.codigo, email);
  return { codigo: String(corpo.codigo || '').trim().toUpperCase(), ...regra };
}

async function rotaCheckout(corpo, env, request) {
  const itens = validarItens(corpo.itens);
  const cliente = validarCliente(corpo.cliente);
  const internacional = cliente.pais !== 'BR';
  const temEuropa = itens.some((i) => i.produto.colecao === 'europa');
  if (temEuropa && itens.some((i) => i.produto.colecao !== 'europa')) {
    throw new ErroCliente('A Europe Collection e a loja do Brasil são compradas separadamente.');
  }
  if (!temEuropa && internacional) {
    throw new ErroCliente('As peças da loja do Brasil são entregues só no Brasil.');
  }
  if (itens.some((i) => i.produto.colecao === 'europa') && !PAISES_EUROPA.includes(cliente.pais)) {
    throw new ErroCliente('A Europe Collection só é entregue em Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido.');
  }
  const moeda = comErroCliente(() => moedaDoPais(tabelaFrete, cliente.pais));
  const forma = internacional ? 'paypal' : ['pix', 'boleto'].includes(corpo.pagamento) ? corpo.pagamento : 'mercadopago';

  // O preço e o frete são recalculados aqui, nunca aceitos do navegador.
  const opcoes = await calcularFrete({ pais: cliente.pais, cep: cliente.cep }, itens, env, corpo.brinde);
  const frete = opcoes.find((o) => o.id === corpo.freteId);
  if (!frete) throw new ErroCliente('Escolha uma opção de frete.');

  // Cupom de boas-vindas: confere aqui se o e-mail tem direito (um uso por e-mail).
  const codigoCupom = corpo.cupom ? String(corpo.cupom).trim().toUpperCase() : '';
  const regraCupom = codigoCupom && moeda === 'BRL' ? await conferirCupom(env, codigoCupom, cliente.email) : null;
  const carrinho = comErroCliente(() => calcularCarrinho(REGRAS, itens, { moeda, pix: forma === 'pix', cupom: regraCupom, brinde: corpo.brinde }));
  const pedido = {
    numero: gerarNumeroPedido(),
    criadoEm: new Date().toISOString(),
    status: 'aguardando pagamento',
    moeda,
    itens: carrinho.linhas.map((l) => {
      const { produto, variante } = itens.find((i) => i.produto.id === l.id && i.variante.id === l.variante) || {};
      const europa = produto?.colecao === 'europa';
      return {
        id: l.id, variante: l.variante, nome: l.detalhe ? `${l.nome} (${l.detalhe})` : l.nome, qtd: l.qtd, preco: l.preco,
        ...(l.precoBrinde != null ? { precoBrinde: l.precoBrinde } : {}),
        // Peça da Europe Collection: vai para a Printful quando o pagamento cair.
        ...(europa ? { europa: true, ...(variante?.printful_sync_id ? { printful_sync_id: variante.printful_sync_id } : {}) } : {}),
      };
    }),
    subtotal: carrinho.subtotal,
    descontos: arredondar(carrinho.descontoQuantidade + carrinho.descontoPix + (carrinho.descontoCupom || 0) + (carrinho.descontoBrinde || 0)),
    ...(carrinho.descontoBrinde ? { brinde: carrinho.descontoBrinde } : {}),
    ...(carrinho.descontoCupom ? { cupom: { codigo: codigoCupom, percentual: carrinho.percentualCupom, ...(carrinho.tipoCupom === 'preco_peca' ? { tipo: 'preco_peca', precoPeca: carrinho.precoPecaCupom } : {}), desconto: carrinho.descontoCupom } } : {}),
    frete: { id: frete.id, nome: frete.nome, preco: frete.preco, dias: frete.dias, prazo: frete.prazo },
    total: arredondar(carrinho.totalProdutos + frete.preco),
    totalProdutos: carrinho.totalProdutos,
    cliente,
    pagamento: forma,
    // Para o Purchase da Meta (API de Conversões) achar a pessoa: cookies do Pixel, IP e navegador.
    ...(request ? { rastreioMeta: rastreioDoCheckout(request, corpo) } : {}),
  };

  if (internacional && !(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET)) return pedidoDemonstracao(pedido, env);
  if (!internacional && !env.MERCADOPAGO_ACCESS_TOKEN) return pedidoDemonstracao(pedido, env);

  // Pagamento dentro do site (Payment Brick e botões do PayPal): sem redirecionar.
  if (corpo.interno === true) {
    pedido.checkoutInterno = true;
    if (internacional) await criarOrdemPaypal(pedido, env);
    await salvarPedido(env, pedido);
    return { numero: pedido.numero, total: pedido.total, moeda, ...(pedido.paypalOrdem ? { paypalOrderId: pedido.paypalOrdem } : {}) };
  }

  const urlPagamento = internacional ? await criarOrdemPaypal(pedido, env) : await criarPreferenciaMercadoPago(pedido, env);
  await salvarPedido(env, pedido);
  return { numero: pedido.numero, total: pedido.total, moeda, urlPagamento };
}

async function pedidoDemonstracao(pedido, env) {
  pedido.status = 'demonstração (sem cobrança)';
  await salvarPedido(env, pedido);
  await avisarVendaNova(env, pedido, { teste: true });
  return { numero: pedido.numero, total: pedido.total, moeda: pedido.moeda, demonstracao: true };
}

async function criarPreferenciaMercadoPago(pedido, env) {
  const site = env.SITE_URL;
  const resposta = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.MERCADOPAGO_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      external_reference: pedido.numero,
      // Um item só com o valor já com descontos: o Mercado Pago não aceita item negativo.
      items: [{
        id: pedido.numero,
        title: `PARANOIA ${pedido.numero}: ${pedido.itens.map((l) => `${l.qtd}x ${l.nome}`).join(', ')}`.slice(0, 250),
        quantity: 1,
        unit_price: pedido.totalProdutos,
        currency_id: 'BRL',
      }],
      shipments: { cost: pedido.frete.preco, mode: 'not_specified' },
      payer: { name: pedido.cliente.nome, email: pedido.cliente.email },
      payment_methods: pedido.pagamento === 'pix'
        // Pix com desconto: o cliente só vê o Pix (e saldo Mercado Pago) na tela de pagamento.
        ? { excluded_payment_types: ['credit_card', 'debit_card', 'ticket', 'atm', 'prepaid_card'].map((id) => ({ id })), installments: 1 }
        : { installments: Number(REGRAS.parcelas_max || 12) },
      statement_descriptor: 'PARANOIA',
      back_urls: {
        success: `${site}/#/obrigado?pedido=${pedido.numero}`,
        pending: `${site}/#/obrigado?pedido=${pedido.numero}&pendente=1`,
        failure: `${site}/#/checkout?falhou=1`,
      },
      auto_return: 'approved',
      notification_url: `${env.API_URL}/api/webhook/mercadopago`,
    }),
  });
  if (!resposta.ok) {
    console.error('Mercado Pago respondeu', resposta.status, await resposta.text());
    throw new Error('Falha no Mercado Pago');
  }
  const preferencia = await resposta.json();
  pedido.mercadopagoPreferencia = preferencia.id;
  return preferencia.init_point;
}

async function rotaWebhookMercadoPago(request, url, env) {
  // O Mercado Pago só avisa o número do pagamento. Buscamos o pagamento direto
  // na API deles, então um aviso falso não muda nada.
  const corpo = await request.json().catch(() => ({}));
  const tipo = corpo.type || url.searchParams.get('type') || url.searchParams.get('topic');
  const idPagamento = corpo.data?.id || url.searchParams.get('data.id') || url.searchParams.get('id');
  if (tipo !== 'payment' || !idPagamento || !env.MERCADOPAGO_ACCESS_TOKEN) return { ok: true };
  const resposta = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(idPagamento)}`, {
    headers: { Authorization: `Bearer ${env.MERCADOPAGO_ACCESS_TOKEN}` },
  });
  if (!resposta.ok) return { ok: true };
  const pagamento = await resposta.json();
  const traducao = { approved: 'pago', pending: 'aguardando pagamento', in_process: 'em análise', rejected: 'recusado', cancelled: 'cancelado', refunded: 'devolvido' };
  // Rede de segurança: pagamento aprovado de um pedido que não ficou guardado vira pedido mesmo assim,
  // com o que o Mercado Pago sabe (valor, cliente, itens), para nunca sumir uma venda paga.
  if (pagamento.status === 'approved' && pagamento.external_reference && env.PEDIDOS
    && !(await env.PEDIDOS.get(`pedido:${pagamento.external_reference}`))) {
    await env.PEDIDOS.put(`pedido:${pagamento.external_reference}`, JSON.stringify(pedidoDoPagamento(pagamento)));
  }
  await atualizarPedido(env, pagamento.external_reference, {
    status: traducao[pagamento.status] || pagamento.status,
    formaPagamento: pagamento.payment_type_id,
    paymentId: String(pagamento.id), // para devolver pelo app
  });
  return { ok: true };
}

// ---------- PayPal (vendas internacionais) ----------

function basePaypal(env) {
  return env.PAYPAL_SANDBOX === 'sim' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}

async function tokenPaypal(env) {
  const resposta = await fetch(`${basePaypal(env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!resposta.ok) throw new Error('Falha ao entrar no PayPal');
  return (await resposta.json()).access_token;
}

async function criarOrdemPaypal(pedido, env) {
  const token = await tokenPaypal(env);
  const valor = (n) => n.toFixed(2);
  const moeda = pedido.moeda;
  const c = pedido.cliente;
  const resposta = await fetch(`${basePaypal(env)}/v2/checkout/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: pedido.numero,
        custom_id: pedido.numero,
        amount: {
          currency_code: moeda,
          value: valor(pedido.total),
          breakdown: {
            item_total: { currency_code: moeda, value: valor(pedido.subtotal) },
            shipping: { currency_code: moeda, value: valor(pedido.frete.preco) },
            discount: { currency_code: moeda, value: valor(pedido.descontos) },
          },
        },
        items: pedido.itens.map((l) => ({ name: l.nome.slice(0, 127), quantity: String(l.qtd), unit_amount: { currency_code: moeda, value: valor(l.preco) } })),
        shipping: {
          name: { full_name: c.nome },
          address: { address_line_1: c.endereco.slice(0, 300), admin_area_2: c.cidade, postal_code: c.cep, country_code: c.pais },
        },
      }],
      application_context: {
        brand_name: 'PARANOIA',
        shipping_preference: 'SET_PROVIDED_ADDRESS',
        user_action: 'PAY_NOW',
        return_url: `${env.SITE_URL}/#/obrigado?pedido=${pedido.numero}&paypal=1`,
        cancel_url: `${env.SITE_URL}/#/checkout?falhou=1`,
      },
    }),
  });
  if (!resposta.ok) {
    console.error('PayPal respondeu', resposta.status, await resposta.text());
    throw new Error('Falha no PayPal');
  }
  const ordem = await resposta.json();
  pedido.paypalOrdem = ordem.id;
  return ordem.links.find((l) => l.rel === 'approve' || l.rel === 'payer-action').href;
}

async function rotaCapturarPaypal(corpo, env) {
  const ordemId = String(corpo.ordem || '');
  if (!/^[A-Z0-9]{5,40}$/.test(ordemId)) throw new ErroCliente('Pagamento PayPal inválido.');
  if (!(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET)) return { status: 'demonstração' };
  const token = await tokenPaypal(env);
  const resposta = await fetch(`${basePaypal(env)}/v2/checkout/orders/${ordemId}/capture`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const ordem = await resposta.json();
  const numero = ordem.purchase_units?.[0]?.reference_id;
  const pago = ordem.status === 'COMPLETED';
  const captura = ordem.purchase_units?.[0]?.payments?.captures?.[0]?.id;
  if (numero) await atualizarPedido(env, numero, { status: pago ? 'pago' : 'aguardando pagamento', formaPagamento: 'paypal', ...(captura ? { paypalCaptura: captura } : {}) });
  return { status: pago ? 'pago' : 'pendente', numero };
}

// ---------- Pedidos (Cloudflare KV, gratuito) ----------

async function salvarPedido(env, pedido) {
  if (!env.PEDIDOS) return;
  await env.PEDIDOS.put(`pedido:${pedido.numero}`, JSON.stringify(pedido));
  await indexarPedidoDoEmail(env, pedido); // para o cliente ver o pedido em "Minha conta"
}

export function pedidoDoPagamento(pagamento) {
  const p = pagamento.payer || {};
  const itens = (pagamento.additional_info?.items || []).map((i) => ({
    id: i.id || '', variante: '', nome: i.title || 'Peça', qtd: Number(i.quantity) || 1, preco: Number(i.unit_price) || 0,
  }));
  const criadoEm = pagamento.date_created ? new Date(pagamento.date_created).toISOString() : new Date().toISOString();
  return {
    numero: pagamento.external_reference,
    status: 'aguardando pagamento', // atualizarPedido logo em seguida põe "pago" e faz os avisos
    moeda: pagamento.currency_id || 'BRL',
    total: Number(pagamento.transaction_amount) || 0,
    subtotal: Number(pagamento.transaction_amount) || 0,
    descontos: [],
    frete: null,
    itens,
    cliente: { nome: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Cliente (ver no Mercado Pago)', email: p.email || '', pais: 'BR' },
    criadoEm,
    recuperado: 'Montado a partir do pagamento do Mercado Pago: confira endereço e itens com o cliente.',
  };
}

async function atualizarPedido(env, numero, mudancas) {
  if (!env.PEDIDOS || !numero) return;
  const atual = await env.PEDIDOS.get(`pedido:${numero}`, 'json');
  if (!atual) return;
  // Um aviso atrasado de "pago" não desfaz uma etapa marcada no app (produção, embalado, enviado...).
  if (['em produção', 'embalado', 'enviado', 'entregue'].includes(atual.status) && mudancas.status === 'pago') delete mudancas.status;
  const novo = { ...atual, ...mudancas, atualizadoEm: new Date().toISOString() };
  // Pagamento confirmado pelo Mercado Pago ou PayPal: o cliente recebe e-mail.
  if (novo.status !== atual.status && novo.status === 'pago') {
    novo.historico = [...(atual.historico || []), { status: novo.status, em: novo.atualizadoEm }];
    const aviso = await avisarCliente(env, novo, novo.status);
    if (aviso) novo.avisos = [...(atual.avisos || []), aviso].slice(-30);
    await esquecerCarrinho(env, novo.cliente?.email); // comprou: sem lembrete de carrinho
    if (novo.cupom) await marcarCupomUsado(env, novo.cliente?.email, novo.numero, novo.cupom.codigo);
    if (!atual.estoqueBaixado) { await baixarEstoque(env, novo.itens); novo.estoqueBaixado = true; }
    const printful = await enviarParaPrintful(env, novo);
    if (printful) novo.printful = printful;
    const compraMeta = await enviarCompraMeta(env, novo); // Purchase da Meta: só aqui, com pagamento aprovado
    if (compraMeta) novo.meta = { ...(atual.meta || {}), compra: compraMeta };
    await avisarVendaNova(env, novo); // notificação no celular do lojista (e e-mail, se o Resend estiver ligado)
  } else if (novo.status !== atual.status && novo.status === 'enviado') {
    // A Printful despachou: o cliente recebe o código de rastreio por e-mail.
    novo.historico = [...(atual.historico || []), { status: novo.status, em: novo.atualizadoEm }];
    const aviso = await avisarCliente(env, novo, novo.status);
    if (aviso) novo.avisos = [...(atual.avisos || []), aviso].slice(-30);
  }
  await env.PEDIDOS.put(`pedido:${numero}`, JSON.stringify(novo));
}

// A Printful avisa quando o pacote da Europe Collection sai: o pedido vira "enviado".
async function rotaWebhookPrintful(request, url, env) {
  const envio = await lerAvisoPrintful(request, url, env);
  if (!envio) return { ok: true };
  const pedido = env.PEDIDOS ? await env.PEDIDOS.get(`pedido:${envio.numero}`, 'json') : null;
  if (!pedido) return { ok: true };
  // Com peça do Brasil junto, o pedido só vira "enviado" quando o Guilherme marcar no app.
  const soEuropa = pedido.itens.every((i) => i.europa);
  await atualizarPedido(env, envio.numero, {
    printful: { ...pedido.printful, rastreio: envio.rastreio, transportadora: envio.transportadora, linkRastreio: envio.linkRastreio },
    ...(soEuropa ? { status: 'enviado', rastreio: envio.rastreio, linkRastreio: envio.linkRastreio } : {}),
  });
  return { ok: true };
}

// Diagnóstico: transportadoras do Melhor Envio com agência ou ponto de postagem na cidade de origem (só com a senha do app).
async function rotaAdminAgencias(request, url, env) {
  const senha = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!env.ADMIN_SENHA || !senhasIguais(senha, env.ADMIN_SENHA)) throw new ErroCliente('Senha errada.');
  const base = env.MELHOR_ENVIO_SANDBOX === 'sim' ? 'https://sandbox.melhorenvio.com.br' : 'https://melhorenvio.com.br';
  const cabecalhos = { Accept: 'application/json', Authorization: `Bearer ${env.MELHOR_ENVIO_TOKEN}`, 'User-Agent': `Loja Paranoia (${env.CONTATO_EMAIL || 'contato@suaparanoia.com.br'})` };
  const cidade = url.searchParams.get('cidade') || 'Ponte Nova';
  const uf = url.searchParams.get('uf') || 'MG';
  const empresas = await (await fetch(`${base}/api/v2/me/shipment/companies`, { headers: cabecalhos })).json();
  const resultado = [];
  for (const e of empresas) {
    const r = await fetch(`${base}/api/v2/me/shipment/agencies?company=${e.id}&country=BR&state=${uf}&city=${encodeURIComponent(cidade)}`, { headers: cabecalhos });
    const ag = await r.json().catch(() => []);
    resultado.push({ id: e.id, nome: e.name, servicos: (e.services || []).map((s) => `${s.id} ${s.name}`), agencias: Array.isArray(ag) ? ag.map((a) => `${a.name} · ${a.address?.address || ''} ${a.address?.number || ''} · ${a.address?.city?.city || ''}`) : ag, ...(url.searchParams.get('bruto') ? { bruto: ag } : {}) });
  }
  return { cidade, uf, resultado };
}

// Diagnóstico: os produtos da loja na Printful, com os ids das variações (só com a senha do app).
// Aviso avulso para clientes (ex.: mudança de site). Só funciona com o segredo ENVIO_AVULSO, criado na hora do envio.
// Manda um e-mail separado para cada destinatário, no layout da loja.
async function rotaAvisoClientes(request, env) {
  const chave = request.headers.get('X-Envio') || '';
  if (!env.ENVIO_AVULSO || !senhasIguais(chave, env.ENVIO_AVULSO)) throw new ErroCliente('Sem permissão.');
  const { para = [], assunto = '', paragrafos = [], copiaOculta = '' } = await request.json();
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const site = env.SITE_URL || 'https://suaparanoia.com.br';
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  ${LOGO_EMAIL}
  ${paragrafos.map((p) => `<p style="font-size:16px;line-height:1.5;margin:0 0 16px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n  ')}
  <p style="margin:24px 0"><a href="${site}/#/conta" style="display:inline-block;background:#e8c547;color:#222222;font-weight:700;text-decoration:none;padding:14px 22px">Ver meu pedido</a></p>
  <p style="font-size:12px;color:#9b9890;margin:32px 0 0">PARANOIA · CNPJ ${CNPJ}<br>${ENDERECO}</p>
</div></body></html>`;
  const texto = [...paragrafos, '', `Ver meu pedido: ${site}/#/conta`, '', `PARANOIA · CNPJ ${CNPJ} · ${ENDERECO}`].join('\n\n');
  const resultados = [];
  for (const email of para) resultados.push({ email, ...(await enviarEmail(env, { para: email, assunto, texto, html, copiaOculta })) });
  return { resultados };
}

// Confere se o Access Token do Mercado Pago funciona. Só devolve sim/não, nada da conta.
async function conferirMercadoPago(env) {
  if (!env.MERCADOPAGO_ACCESS_TOKEN) return { configurado: false };
  const cab = { Authorization: `Bearer ${env.MERCADOPAGO_ACCESS_TOKEN}` };
  const r = await fetch('https://api.mercadopago.com/v1/payment_methods', { headers: cab });
  const busca = await fetch('https://api.mercadopago.com/v1/payments/search?limit=1', { headers: cab });
  return {
    configurado: true,
    producao: String(env.MERCADOPAGO_ACCESS_TOKEN).startsWith('APP_USR-'),
    chaveFunciona: r.ok,
    apiPagamentosFunciona: busca.ok,
    pix: r.ok ? (await r.json()).some((m) => m.id === 'pix') : null,
  };
}

async function rotaAdminPrintful(request, env) {
  const senha = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!env.ADMIN_SENHA || !senhasIguais(senha, env.ADMIN_SENHA)) throw new ErroCliente('Senha errada.');
  return listarProdutosPrintful(env);
}

async function rotaAdminPedidos(request, env) {
  const senha = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!env.ADMIN_SENHA || !senhasIguais(senha, env.ADMIN_SENHA)) throw new ErroCliente('Senha errada.');
  if (!env.PEDIDOS) return { pedidos: [] };
  const lista = await env.PEDIDOS.list({ prefix: 'pedido:', limit: 200 });
  const pedidos = await Promise.all(lista.keys.map((k) => env.PEDIDOS.get(k.name, 'json')));
  return { pedidos: pedidos.filter(Boolean).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)) };
}

function senhasIguais(a, b) {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

// ---------- Validação ----------

function validarItens(itens) {
  if (!Array.isArray(itens) || !itens.length || itens.length > 30) throw new ErroCliente('Carrinho vazio.');
  return itens.map((item) => {
    const produto = PRODUTOS.get(item.id);
    if (!produto || produto.oculto) throw new ErroCliente('Produto não encontrado.');
    const variante = acharVariante(produto, item.variante);
    if (!variante) throw new ErroCliente(`Escolha tamanho, cor e modelo de ${produto.nome}.`);
    if (produto.em_breve) throw new ErroCliente(`${produto.nome} ainda não foi lançado. Chega em breve.`);
    if (produto.esgotado) throw new ErroCliente(`${produto.nome} esgotou.`);
    if (!String(item.variante).includes('~') && temGramatura(produto, variante.valores)) throw new ErroCliente(`Escolha a gramatura de ${produto.nome} (170 g ou 240 g).`);
    if (!variante.disponivel || variante.estoque === 0) throw new ErroCliente(`${produto.nome} (${variante.valores.join(', ')}) esgotou.`);
    const qtd = Math.trunc(Number(item.qtd));
    if (!(qtd >= 1 && qtd <= 10)) throw new ErroCliente('Quantidade inválida.');
    if (typeof variante.estoque === 'number' && qtd > variante.estoque) throw new ErroCliente(`Só ${variante.estoque === 1 ? 'resta 1 unidade' : `restam ${variante.estoque} unidades`} de ${produto.nome} (${variante.valores.join(', ')}).`);
    return { produto, variante, qtd };
  });
}

function validarCliente(c) {
  if (!c || typeof c !== 'object') throw new ErroCliente('Preencha seus dados.');
  const texto = (v, max = 200) => String(v || '').trim().slice(0, max);
  const cliente = {
    nome: texto(c.nome, 120),
    email: texto(c.email, 120),
    telefone: texto(c.telefone, 30),
    pais: texto(c.pais || 'BR', 2).toUpperCase(),
    cep: texto(c.cep, 20),
    endereco: texto(c.endereco, 300),
    cidade: texto(c.cidade, 100),
    estado: texto(c.estado, 60),
    documento: texto(c.documento, 20),
  };
  if (cliente.nome.length < 3) throw new ErroCliente('Informe seu nome completo.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email)) throw new ErroCliente('E-mail inválido.');
  if (!cliente.endereco || !cliente.cidade) throw new ErroCliente('Preencha o endereço de entrega.');
  if (cliente.pais === 'BR' && limparCep(cliente.cep).length !== 8) throw new ErroCliente('CEP inválido.');
  return cliente;
}

// ---------- Utilidades ----------

// "2026-12-13T03:30:00.000-03:00", o formato que o Mercado Pago pede para datas.
function horarioDeBrasilia(ms) {
  return `${new Date(ms - 3 * 3600e3).toISOString().slice(0, 23)}-03:00`;
}

function comErroCliente(fn) {
  try { return fn(); } catch (e) { throw new ErroCliente(e.message); }
}

function gerarNumeroPedido() {
  const data = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const aleatorio = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().slice(0, 5);
  return `PN${data}-${aleatorio}`;
}

// ---------- Pagamento dentro do site ----------

// Chaves públicas que o navegador precisa para desenhar o Brick e os botões do PayPal.
function configuracaoPublica(env) {
  return {
    mercadopagoPublicKey: env.MERCADOPAGO_PUBLIC_KEY || null,
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    paypalClientId: env.PAYPAL_CLIENT_ID || null,
    paypalSandbox: env.PAYPAL_SANDBOX === 'sim',
  };
}

const METODOS_BOLETO = ['bolbradesco', 'pec'];

async function rotaPagarMercadoPago(corpo, env) {
  const numero = String(corpo.numero || '');
  const f = corpo.formData && typeof corpo.formData === 'object' ? corpo.formData : null;
  if (!/^[A-Za-z0-9-]{4,40}$/.test(numero) || !f) throw new ErroCliente('Pagamento inválido.');
  if (!env.MERCADOPAGO_ACCESS_TOKEN || !env.PEDIDOS) throw new ErroCliente('O pagamento ainda não está ligado na loja.');
  const pedido = await env.PEDIDOS.get(`pedido:${numero}`, 'json');
  if (!pedido || pedido.moeda !== 'BRL' || pedido.pagamento === 'paypal') throw new ErroCliente('Pedido não encontrado.');
  if (!['aguardando pagamento', 'em análise', 'recusado'].includes(pedido.status)) throw new ErroCliente('Este pedido já foi pago ou cancelado.');

  // A forma escolhida no checkout define o preço (o Pix tem desconto), então o Brick tem que bater com ela.
  const metodo = String(f.payment_method_id || '');
  const ehPix = metodo === 'pix';
  const ehBoleto = METODOS_BOLETO.includes(metodo);
  if (pedido.pagamento === 'pix' && !ehPix) throw new ErroCliente('Este pedido é para pagar com Pix.');
  if (pedido.pagamento === 'boleto' && !ehBoleto) throw new ErroCliente('Este pedido é para pagar com boleto.');
  if (pedido.pagamento === 'mercadopago' && (ehPix || ehBoleto || !f.token)) throw new ErroCliente('Este pedido é para pagar com cartão.');

  const payer = f.payer && typeof f.payer === 'object' ? f.payer : {};
  const nome = pedido.cliente.nome.split(' ');
  const corpoPagamento = {
    transaction_amount: pedido.total, // nunca o valor que veio do navegador
    description: `PARANOIA ${pedido.numero}`,
    external_reference: pedido.numero,
    notification_url: `${env.API_URL}/api/webhook/mercadopago`,
    payment_method_id: metodo,
    payer: {
      email: String(payer.email || pedido.cliente.email).slice(0, 120),
      first_name: String(payer.first_name || nome[0] || '').slice(0, 60),
      last_name: String(payer.last_name || nome.slice(1).join(' ') || '').slice(0, 60),
      ...(payer.identification?.number ? { identification: { type: String(payer.identification.type || 'CPF').slice(0, 10), number: String(payer.identification.number).replace(/\D/g, '').slice(0, 20) } } : {}),
      ...(ehBoleto && payer.address ? { address: payer.address } : {}),
    },
    // Pix vale 30 minutos (o mínimo do Mercado Pago; sem isso ele dá 24 horas).
    ...(ehPix ? { date_of_expiration: horarioDeBrasilia(Date.now() + 30 * 60e3) } : {}),
    ...(ehPix || ehBoleto ? {} : {
      token: String(f.token).slice(0, 200),
      installments: Math.max(1, Math.min(12, Math.trunc(Number(f.installments) || 1))),
      ...(f.issuer_id ? { issuer_id: String(f.issuer_id).slice(0, 20) } : {}),
    }),
  };
  const resposta = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.MERCADOPAGO_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      // Mesmo pedido + mesmo cartão (token) ou mesmo Pix/boleto: o Mercado Pago não cobra duas vezes.
      'X-Idempotency-Key': `${pedido.numero}-${ehPix || ehBoleto ? metodo : String(f.token).slice(-24)}`,
    },
    body: JSON.stringify(corpoPagamento),
  });
  const pagamento = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    console.error('Mercado Pago respondeu', resposta.status, JSON.stringify(pagamento).slice(0, 500));
    throw new ErroCliente('O Mercado Pago não aceitou o pagamento. Confira os dados e tente de novo.');
  }

  const mudancas = { paymentId: String(pagamento.id), formaPagamento: pagamento.payment_type_id || metodo };
  if (pagamento.status === 'approved') mudancas.status = 'pago';
  else if (pagamento.status === 'in_process') mudancas.status = 'em análise';
  await atualizarPedido(env, pedido.numero, mudancas);

  const resultado = { status: pagamento.status, detalhe: pagamento.status_detail, paymentId: String(pagamento.id) };
  if (ehPix) {
    const t = pagamento.point_of_interaction?.transaction_data || {};
    resultado.pix = { codigo: t.qr_code || '', imagem: t.qr_code_base64 || '', expiraEm: pagamento.date_of_expiration || null };
  }
  if (ehBoleto) {
    resultado.boleto = { url: pagamento.transaction_details?.external_resource_url || '', codigo: pagamento.barcode?.content || pagamento.transaction_details?.digitable_line || '' };
  }
  return resultado;
}

// O site pergunta a cada 5 s enquanto mostra o QR do Pix.
async function statusDoPedido(numero, env) {
  const pedido = env.PEDIDOS ? await env.PEDIDOS.get(`pedido:${numero}`, 'json') : null;
  if (!pedido) throw new ErroCliente('Pedido não encontrado.');
  return { status: pedido.status };
}

function statusConfiguracao(env) {
  return {
    freteReal: Boolean(env.MELHOR_ENVIO_TOKEN),
    fretePrintful: Boolean(env.PRINTFUL_TOKEN),
    printfulConfirmaSozinho: env.PRINTFUL_CONFIRMAR === 'sim',
    mercadoPago: Boolean(env.MERCADOPAGO_ACCESS_TOKEN),
    paypal: Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET),
    pedidosSalvos: Boolean(env.PEDIDOS),
    metaPixel: env.META_PIXEL_ID || null,
    metaConversoes: Boolean(env.META_PIXEL_ID && env.META_CAPI_TOKEN),
  };
}

async function lerJson(request) {
  try { return await request.json(); } catch { throw new ErroCliente('Pedido mal formatado.'); }
}

function cabecalhosCors(request, env) {
  const origem = request.headers.get('Origin') || '';
  const permitidas = String(env.SITES_PERMITIDOS || env.SITE_URL || '').split(',').map((s) => s.trim()).filter(Boolean);
  const liberar = !permitidas.length || permitidas.includes(origem) || origem.startsWith('http://localhost');
  return {
    'Access-Control-Allow-Origin': liberar ? origem || '*' : permitidas[0],
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

