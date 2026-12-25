// Testes do servidor sem internet: Melhor Envio, Mercado Pago e PayPal são simulados.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';
import catalogo from '../../site/produtos.json' with { type: 'json' };

// Acha o id da variação pelo produto e pelos valores (tamanho, cor, modelo).
function variante(idProduto, ...valores) {
  const p = catalogo.produtos.find((x) => x.id === idProduto);
  return p.variantes.find((v) => valores.every((val) => v.valores.includes(val))).id;
}
const NMA = 'camiseta-negative-mental-attitude';
const NMA_G = variante(NMA, 'G', 'Básica');
const BF = 'camiseta-oversized-blinding-faith';
const BF_M_OVER = variante(BF, 'M', 'Oversized');

function kvFalso() {
  const dados = new Map();
  return {
    dados,
    async get(k, tipo) { const v = dados.get(k); return v && tipo === 'json' ? JSON.parse(v) : v ?? null; },
    async put(k, v) { dados.set(k, v); },
    async delete(k) { dados.delete(k); },
    async list({ prefix }) { return { keys: [...dados.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; },
  };
}

let chamadas;
function simularApis(respostas) {
  chamadas = [];
  globalThis.fetch = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), opcoes });
    const achada = Object.entries(respostas).find(([trecho]) => String(url).includes(trecho));
    if (!achada) throw new Error(`chamada inesperada: ${url}`);
    return new Response(JSON.stringify(achada[1]), { status: 200 });
  };
}

const chamar = (caminho, corpo, env, metodo = 'POST', cabecalhos = {}) =>
  servidor.fetch(new Request(`https://api.teste${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Origin: 'https://loja.teste', ...cabecalhos },
    body: corpo ? JSON.stringify(corpo) : undefined,
  }), env);

const itens = [{ id: NMA, variante: NMA_G, qtd: 2 }];
const clienteBR = { nome: 'Maria Teste', email: 'maria@exemplo.com', pais: 'BR', cep: '30140-071', endereco: 'Rua A, 10', cidade: 'Belo Horizonte', estado: 'MG' };
const clienteUS = { nome: 'John Test', email: 'john@example.com', pais: 'US', cep: '10001', endereco: '5th Ave 1', cidade: 'New York' };

beforeEach(() => simularApis({}));

test('modo demonstração: frete por tabela no Brasil', async () => {
  const r = await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '30140071' } }, {});
  const { opcoes } = await r.json();
  assert.equal(r.status, 200);
  // Correios e outras transportadoras, da mais barata para a mais cara
  assert.deepEqual(opcoes.map((o) => o.id), ['jet', 'jadlog', 'pac', 'sedex', 'retirada']);
  const pac = opcoes.find((o) => o.id === 'pac');
  assert.equal(pac.preco, 22.9); // sudeste 19,90 + 1 item extra 3,00
  assert.equal(pac.dias, 7);
  assert.ok(opcoes.filter((o) => !o.retirada).every((o, i, l) => i === 0 || o.preco >= l[i - 1].preco));
});

test('frete grátis acima de R$ 290 na opção mais barata', async () => {
  // 3 camisetas de 119,90 = 359,70, com 11% de desconto = 320,13: passa de 290
  const r = await chamar('/api/frete', { itens: [{ id: NMA, variante: NMA_G, qtd: 3 }], destino: { cep: '30140071' } }, {});
  const { opcoes } = await r.json();
  assert.equal(opcoes[0].preco, 0);
  assert.equal(opcoes.filter((o) => o.preco === 0 && !o.retirada).length, 1);
  assert.ok(opcoes.find((o) => o.id === 'sedex').preco > 0);
});

test('retirada grátis em Ponte Nova só para CEP de MG, e o checkout aceita', async () => {
  const mg = await (await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '35430205' } }, {})).json();
  const ret = mg.opcoes.find((o) => o.id === 'retirada');
  assert.equal(ret.preco, 0);
  assert.equal(ret.nome, 'Retirar em Ponte Nova');
  const sp = await (await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '01310100' } }, {})).json();
  assert.ok(!sp.opcoes.some((o) => o.id === 'retirada'));
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'p', init_point: 'https://mp.teste/x' } });
  const env = { MERCADOPAGO_ACCESS_TOKEN: 'mp', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste' };
  const r = await chamar('/api/checkout', { itens, freteId: 'retirada', cliente: { ...clienteBR, endereco: 'Retirada em Ponte Nova (combinar pelo WhatsApp)' }, pagamento: 'pix' }, env);
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(chamadas[0].opcoes.body).shipments.cost, 0);
  const sp2 = await chamar('/api/checkout', { itens, freteId: 'retirada', cliente: { ...clienteBR, cep: '01310-100' }, pagamento: 'pix' }, env);
  assert.equal(sp2.status, 400);
});

test('CEP errado dá mensagem clara', async () => {
  const r = await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '123' } }, {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /CEP inválido/);
});

test('produto sem variação escolhida é recusado', async () => {
  const r = await chamar('/api/frete', { itens: [{ id: NMA, qtd: 1 }], destino: { cep: '30140071' } }, {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /tamanho/);
});

test('modelo Oversized custa mais que a Básica', async () => {
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'p', init_point: 'https://mp.teste/x' } });
  const env = { MERCADOPAGO_ACCESS_TOKEN: 'mp', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste' };
  await chamar('/api/checkout', { itens: [{ id: BF, variante: BF_M_OVER, qtd: 1 }], freteId: 'pac', cliente: clienteBR, pagamento: 'cartao' }, env);
  assert.equal(JSON.parse(chamadas[0].opcoes.body).items[0].unit_price, 149.9);
});

test('frete internacional: euro na Europa, dólar no resto', async () => {
  const pt = (await (await chamar('/api/frete', { itens, destino: { pais: 'PT' } }, {})).json()).opcoes[0];
  assert.equal(pt.moeda, 'EUR');
  assert.equal(pt.preco, 27.5); // europa 24 + 1 extra 3,50
  const us = (await (await chamar('/api/frete', { itens, destino: { pais: 'US' } }, {})).json()).opcoes[0];
  assert.equal(us.moeda, 'USD');
});

test('com token, frete vem do Melhor Envio', async () => {
  simularApis({
    'melhorenvio.com.br/api/v2/me/shipment/calculate': [
      { id: 2, name: 'SEDEX', price: '41.10', delivery_time: 3, company: { name: 'Correios' } },
      { id: 1, name: 'PAC', price: '23.45', delivery_time: 8, company: { name: 'Correios' } },
      { id: 3, name: '.Package', error: 'Serviço indisponível', company: { name: 'Jadlog' } },
    ],
  });
  const env = { MELHOR_ENVIO_TOKEN: 'tok', CEP_ORIGEM: '01001-000', MELHOR_ENVIO_SANDBOX: 'sim' };
  const r = await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '30140071' } }, env);
  const { opcoes } = await r.json();
  assert.deepEqual(opcoes.map((o) => [o.id, o.preco, o.dias]), [['me-1', 23.45, 8], ['me-2', 41.1, 3], ['retirada', 0, undefined]]);
  const enviado = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(enviado.from.postal_code, '01001000');
  assert.equal(enviado.products[0].quantity, 2);
  assert.ok(chamadas[0].url.startsWith('https://sandbox.'));
});

test('checkout no Brasil cria pagamento no Mercado Pago com o preço do catálogo', async () => {
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'pref-1', init_point: 'https://mp.teste/pagar' } });
  const PEDIDOS = kvFalso();
  const env = { MERCADOPAGO_ACCESS_TOKEN: 'mp', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste', PEDIDOS };
  // O navegador tenta mandar um preço falso; o servidor ignora.
  const r = await chamar('/api/checkout', { itens: [{ ...itens[0], preco: 1 }], freteId: 'pac', cliente: clienteBR }, env);
  const dados = await r.json();
  assert.equal(r.status, 200, JSON.stringify(dados));
  assert.equal(dados.urlPagamento, 'https://mp.teste/pagar');
  const preferencia = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(preferencia.items[0].unit_price, 239.8); // 2 × 119,90 do catálogo
  assert.match(preferencia.items[0].title, /2x Negative Mental Attitude \(G, Preto, Básica\)/);
  assert.equal(preferencia.shipments.cost, 22.9);
  assert.equal(preferencia.payment_methods.installments, 12);
  assert.equal(dados.total, 262.7);
  const salvo = JSON.parse([...PEDIDOS.dados.values()][0]);
  assert.equal(salvo.cliente.cidade, 'Belo Horizonte');
  assert.equal(salvo.status, 'aguardando pagamento');
});

test('Pix sem desconto (regra da loja) e só Pix na tela de pagamento; 4 camisetas ganham 12%', async () => {
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'pref-2', init_point: 'https://mp.teste/pix' } });
  const env = { MERCADOPAGO_ACCESS_TOKEN: 'mp', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste' };
  const quatro = [{ id: NMA, variante: NMA_G, qtd: 2 }, { id: BF, variante: BF_M_OVER, qtd: 2 }];
  const r = await chamar('/api/checkout', { itens: quatro, freteId: 'jet', cliente: clienteBR, pagamento: 'pix' }, env);
  assert.equal(r.status, 200);
  const preferencia = JSON.parse(chamadas[0].opcoes.body);
  // (2×119,90 + 2×149,90) = 539,60; −12% = 474,85; Pix sem desconto
  assert.equal(preferencia.items[0].unit_price, 474.85);
  assert.equal(preferencia.shipments.cost, 0); // frete grátis na opção mais barata (J&T no modo demonstração)
  const excluidos = preferencia.payment_methods.excluded_payment_types.map((t) => t.id);
  assert.ok(excluidos.includes('credit_card') && excluidos.includes('ticket') && !excluidos.includes('bank_transfer'));
});

test('aviso do Mercado Pago marca o pedido como pago', async () => {
  const PEDIDOS = kvFalso();
  await PEDIDOS.put('pedido:PN1', JSON.stringify({ numero: 'PN1', status: 'aguardando pagamento', criadoEm: 'x' }));
  simularApis({ 'api.mercadopago.com/v1/payments/999': { status: 'approved', external_reference: 'PN1', payment_type_id: 'bank_transfer' } });
  const r = await chamar('/api/webhook/mercadopago', { type: 'payment', data: { id: '999' } }, { MERCADOPAGO_ACCESS_TOKEN: 'mp', PEDIDOS });
  assert.equal(r.status, 200);
  assert.equal((await PEDIDOS.get('pedido:PN1', 'json')).status, 'pago');
});

test('loja do Brasil não vende para fora; Europe Collection cria ordem no PayPal em euro', async () => {
  const fora = await chamar('/api/checkout', { itens, freteId: 'int-america_do_norte', cliente: clienteUS }, {});
  assert.equal(fora.status, 400);
  simularApis({
    '/v1/oauth2/token': { access_token: 'pp' },
    '/v2/checkout/orders': { id: 'ORDEM123', links: [{ rel: 'approve', href: 'https://paypal.teste/aprovar' }] },
  });
  const eu = catalogo.produtos.find((p) => p.colecao === 'europa' && p.variantes.some((x) => x.disponivel));
  const itensEU = [{ id: eu.id, variante: eu.variantes.find((x) => x.disponivel).id, qtd: 1 }];
  const clienteDE = { ...clienteBR, pais: 'DE', cep: '10115', estado: 'BE', cidade: 'Berlin' };
  const env = { PAYPAL_CLIENT_ID: 'a', PAYPAL_SECRET: 'b', PAYPAL_SANDBOX: 'sim', SITE_URL: 'https://loja.teste' };
  const r = await chamar('/api/checkout', { itens: itensEU, freteId: 'pf-STANDARD', cliente: clienteDE }, env);
  const dados = await r.json();
  assert.equal(r.status, 200, JSON.stringify(dados));
  assert.equal(dados.urlPagamento, 'https://paypal.teste/aprovar');
  assert.equal(dados.moeda, 'EUR');
  const ordem = JSON.parse(chamadas[1].opcoes.body);
  assert.equal(ordem.purchase_units[0].amount.currency_code, 'EUR');
  const misturado = await chamar('/api/checkout', { itens: [...itens, ...itensEU], freteId: 'pf-STANDARD', cliente: clienteDE }, env);
  assert.equal(misturado.status, 400);
});

test('sem chaves, checkout fica em demonstração e não cobra', async () => {
  const r = await chamar('/api/checkout', { itens, freteId: 'sedex', cliente: clienteBR }, {});
  const dados = await r.json();
  assert.equal(dados.demonstracao, true);
  assert.equal(chamadas.length, 0);
});

test('lista de pedidos exige senha', async () => {
  const env = { ADMIN_SENHA: 'segredo', PEDIDOS: kvFalso() };
  assert.equal((await chamar('/api/admin/pedidos', null, env, 'GET', { Authorization: 'Bearer errada' })).status, 400);
  assert.equal((await chamar('/api/admin/pedidos', null, env, 'GET', { Authorization: 'Bearer segredo' })).status, 200);
});

test('Europe Collection só vai para países da Europa atendidos', async () => {
  const eu = catalogo.produtos.find((p) => p.colecao === 'europa');
  const v = eu.variantes.find((x) => x.disponivel);
  const itens = [{ id: eu.id, variante: v.id, qtd: 1 }];
  const r = await chamar('/api/checkout', { itens, freteId: 'pac', cliente: clienteBR, pagamento: 'pix' }, {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /Europe Collection/);
});

test('cupom BEMVINDO10: só para e-mail inscrito, uma vez, marcado como usado quando o pagamento cai', async () => {
  const PEDIDOS = kvFalso();
  const env = { MERCADOPAGO_ACCESS_TOKEN: 'mp', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste', PEDIDOS };
  const uma = [{ id: NMA, variante: NMA_G, qtd: 1 }];
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'p', init_point: 'https://mp.teste/x' } });
  // sem inscrição, o cupom é recusado
  let r = await chamar('/api/checkout', { itens: uma, freteId: 'pac', cliente: clienteBR, cupom: 'BEMVINDO10' }, env);
  assert.equal(r.status, 400);
  await chamar('/api/inscricao', { email: clienteBR.email, oferta: 'primeira-compra', consentimento: true }, env);
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'p', init_point: 'https://mp.teste/x' } });
  r = await chamar('/api/checkout', { itens: uma, freteId: 'pac', cliente: clienteBR, cupom: 'bemvindo10' }, env);
  const dados = await r.json();
  assert.equal(r.status, 200, JSON.stringify(dados));
  assert.equal(JSON.parse(chamadas[0].opcoes.body).items[0].unit_price, 107.91); // 119,90 − 10%
  const pedido = await PEDIDOS.get(`pedido:${dados.numero}`, 'json');
  assert.equal(pedido.cupom.codigo, 'BEMVINDO10');
  // pagamento confirmado: o cupom fica usado
  simularApis({ 'api.mercadopago.com/v1/payments/77': { status: 'approved', external_reference: dados.numero, payment_type_id: 'credit_card' } });
  await chamar('/api/webhook/mercadopago', { type: 'payment', data: { id: '77' } }, env);
  simularApis({ 'api.mercadopago.com/checkout/preferences': { id: 'p', init_point: 'https://mp.teste/x' } });
  r = await chamar('/api/checkout', { itens: uma, freteId: 'pac', cliente: clienteBR, cupom: 'BEMVINDO10' }, env);
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /já usou/);
});

test('pagamento dentro do site: Pix com QR, status e cartão aprovado marca como pago', async () => {
  const PEDIDOS = kvFalso();
  const env = { MERCADOPAGO_ACCESS_TOKEN: 'mp', MERCADOPAGO_PUBLIC_KEY: 'APP_USR-pub', PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_SANDBOX: 'sim', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste', PEDIDOS };
  const config = await (await chamar('/api/config', null, env, 'GET')).json();
  assert.deepEqual(config, { mercadopagoPublicKey: 'APP_USR-pub', googleClientId: null, paypalClientId: 'pp-id', paypalSandbox: true });

  // Pix: o pedido nasce sem preferência e sem link
  simularApis({});
  let r = await chamar('/api/checkout', { itens, freteId: 'pac', cliente: clienteBR, pagamento: 'pix', interno: true }, env);
  const pix = await r.json();
  assert.equal(r.status, 200, JSON.stringify(pix));
  assert.equal(pix.urlPagamento, undefined);
  assert.equal(chamadas.length, 0);
  // cartão num pedido de Pix é recusado
  r = await chamar('/api/pagamento/mercadopago', { numero: pix.numero, formData: { payment_method_id: 'visa', token: 'tok', installments: 1 } }, env);
  assert.equal(r.status, 400);
  simularApis({ 'api.mercadopago.com/v1/payments': { id: 555, status: 'pending', status_detail: 'pending_waiting_transfer', date_of_expiration: '2026-12-12T10:00:00.000-03:00', point_of_interaction: { transaction_data: { qr_code: '000201PIX', qr_code_base64: 'iVBOR' } } } });
  r = await chamar('/api/pagamento/mercadopago', { numero: pix.numero, formData: { payment_method_id: 'pix', transaction_amount: 1, payer: { email: 'maria@exemplo.com' } } }, env);
  const resPix = await r.json();
  assert.equal(r.status, 200, JSON.stringify(resPix));
  assert.deepEqual(resPix.pix, { codigo: '000201PIX', imagem: 'iVBOR', expiraEm: '2026-12-12T10:00:00.000-03:00' });
  const enviado = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(enviado.transaction_amount, pix.total); // o valor do navegador (1) é ignorado
  assert.equal(enviado.external_reference, pix.numero);
  const expira = Date.parse(enviado.date_of_expiration);
  assert.match(enviado.date_of_expiration, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}-03:00$/);
  assert.ok(Math.abs(expira - Date.now() - 30 * 60e3) < 60e3); // Pix vale 30 minutos
  assert.ok(chamadas[0].opcoes.headers['X-Idempotency-Key'].startsWith(pix.numero));
  assert.equal((await (await chamar(`/api/pedido/${pix.numero}/status`, null, env, 'GET')).json()).status, 'aguardando pagamento');

  // Cartão aprovado na hora
  simularApis({});
  const cartao = await (await chamar('/api/checkout', { itens, freteId: 'pac', cliente: clienteBR, pagamento: 'mercadopago', interno: true }, env)).json();
  simularApis({ 'api.mercadopago.com/v1/payments': { id: 777, status: 'approved', status_detail: 'accredited', payment_type_id: 'credit_card' } });
  r = await chamar('/api/pagamento/mercadopago', { numero: cartao.numero, formData: { payment_method_id: 'master', token: 'tok-abc', installments: 30, issuer_id: '24', payer: { email: 'maria@exemplo.com', identification: { type: 'CPF', number: '123.456.789-00' } } } }, env);
  assert.equal((await r.json()).status, 'approved');
  const corpoCartao = JSON.parse(chamadas[0].opcoes.body);
  assert.equal(corpoCartao.installments, 12);
  assert.equal(corpoCartao.payer.identification.number, '12345678900');
  assert.equal((await (await chamar(`/api/pedido/${cartao.numero}/status`, null, env, 'GET')).json()).status, 'pago');
  // pedido pago não aceita outro pagamento
  r = await chamar('/api/pagamento/mercadopago', { numero: cartao.numero, formData: { payment_method_id: 'master', token: 'tok-2' } }, env);
  assert.equal(r.status, 400);
});

test('pagamento dentro do site: PayPal devolve o id da ordem', async () => {
  simularApis({
    '/v1/oauth2/token': { access_token: 'pp' },
    '/v2/checkout/orders': { id: 'ORDEM999', links: [{ rel: 'approve', href: 'https://paypal.teste/aprovar' }] },
  });
  const env = { PAYPAL_CLIENT_ID: 'id', PAYPAL_SECRET: 's', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste', PEDIDOS: kvFalso() };
  const eu = catalogo.produtos.find((p) => p.colecao === 'europa' && p.variantes.some((x) => x.disponivel));
  const itensEU = [{ id: eu.id, variante: eu.variantes.find((x) => x.disponivel).id, qtd: 1 }];
  const clientePT = { ...clienteBR, pais: 'PT', cep: '1000-001', estado: 'Lisboa', cidade: 'Lisboa' };
  const r = await chamar('/api/checkout', { itens: itensEU, freteId: 'pf-STANDARD', cliente: clientePT, pagamento: 'paypal', interno: true }, env);
  const dados = await r.json();
  if (r.status !== 200) return assert.fail(JSON.stringify(dados));
  assert.equal(dados.paypalOrderId, 'ORDEM999');
  assert.equal(dados.moeda, 'EUR');
});

test('Europe Collection: frete da Printful, com tabela quando não há token', async () => {
  const eu = catalogo.produtos.find((p) => p.colecao === 'europa');
  const v = eu.variantes.find((x) => x.disponivel);
  const itensEU = [{ id: eu.id, variante: v.id, qtd: 2 }];
  const semToken = (await (await chamar('/api/frete', { itens: itensEU, destino: { pais: 'DE' } }, {})).json()).opcoes;
  assert.deepEqual(semToken.map((o) => [o.id, o.preco, o.moeda]), [['pf-STANDARD', 7.99, 'EUR']]);

  simularApis({ 'api.printful.com/shipping/rates': { code: 200, result: [
    { id: 'STANDARD', name: 'Flat Rate (Estimated delivery: Dec 18-22)', rate: '6.49', currency: 'EUR', minDeliveryDays: 3, maxDeliveryDays: 6 },
  ] } });
  const env = { PRINTFUL_TOKEN: 'pf', PRINTFUL_LOJA_ID: '123' };
  const comToken = (await (await chamar('/api/frete', { itens: itensEU, destino: { pais: 'PT', cep: '1000-001' } }, env)).json()).opcoes;
  assert.deepEqual(comToken.map((o) => [o.id, o.nome, o.preco, o.prazo]), [['pf-STANDARD', 'Printful Flat Rate', 6.49, '3 a 6 dias úteis']]);
  const enviado = JSON.parse(chamadas[0].opcoes.body);
  assert.deepEqual(enviado.items, [{ external_variant_id: v.id, quantity: 2 }]);
  assert.equal(enviado.recipient.country_code, 'PT');
  assert.equal(chamadas[0].opcoes.headers['X-PF-Store-Id'], '123');

  // Com peça do Brasil junto, soma o envio internacional dos Correios.
  const misto = (await (await chamar('/api/frete', { itens: [...itensEU, { id: NMA, variante: NMA_G, qtd: 1 }], destino: { pais: 'PT' } }, env)).json()).opcoes;
  assert.equal(misto[0].preco, 30.49);

  const fora = await chamar('/api/frete', { itens: itensEU, destino: { pais: 'US' } }, env);
  assert.equal(fora.status, 400);
});

test('Europe Collection paga vai sozinha para a Printful, e o envio dela marca o pedido como enviado', async () => {
  const eu = catalogo.produtos.find((p) => p.colecao === 'europa');
  const v = eu.variantes.find((x) => x.disponivel);
  const PEDIDOS = kvFalso();
  const env = { PAYPAL_CLIENT_ID: 'a', PAYPAL_SECRET: 'b', PAYPAL_SANDBOX: 'sim', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste', PEDIDOS, PRINTFUL_TOKEN: 'pf' };
  simularApis({
    'api.printful.com/shipping/rates': { result: [{ id: 'STANDARD', name: 'Flat Rate', rate: '5.50', currency: 'EUR', minDeliveryDays: 3, maxDeliveryDays: 5 }] },
    'oauth2/token': { access_token: 'tk' },
    'v2/checkout/orders/ORDEM1/capture': { status: 'COMPLETED', purchase_units: [{ reference_id: 'X' }] },
    'v2/checkout/orders': { id: 'ORDEM1', links: [{ rel: 'approve', href: 'https://paypal/approve' }] },
    'api.printful.com/orders': { result: { id: 9876, status: 'draft', dashboard_url: 'https://printful/9876' } },
    'api.printful.com/webhooks': { result: {} },
  });
  const clientePT = { nome: 'Ana Teste', email: 'ana@exemplo.pt', pais: 'PT', cep: '1000-001', endereco: 'Rua Augusta 10', cidade: 'Lisboa' };
  const r = await (await chamar('/api/checkout', { itens: [{ id: eu.id, variante: v.id, qtd: 1 }], freteId: 'pf-STANDARD', cliente: clientePT, interno: true }, env)).json();
  const numero = r.numero;
  assert.ok(numero, JSON.stringify(r));
  const salvo = JSON.parse(PEDIDOS.dados.get(`pedido:${numero}`));
  assert.equal(salvo.itens[0].europa, true);
  // Pagamento cai: o pedido é criado na Printful como rascunho.
  const cap = PEDIDOS.dados.get(`pedido:${numero}`); const p = JSON.parse(cap); p.paypalOrdem = 'ORDEM1'; PEDIDOS.dados.set(`pedido:${numero}`, JSON.stringify(p));
  simularApis({
    'oauth2/token': { access_token: 'tk' },
    'v2/checkout/orders/ORDEM1/capture': { status: 'COMPLETED', purchase_units: [{ reference_id: numero, custom_id: numero }] },
    'v2/checkout/orders/ORDEM1': { status: 'COMPLETED', purchase_units: [{ reference_id: numero, custom_id: numero }] },
    'api.printful.com/orders': { result: { id: 9876, status: 'draft', dashboard_url: 'https://printful/9876' } },
    'api.printful.com/webhooks': { result: {} },
  });
  await chamar('/api/paypal/capturar', { ordem: 'ORDEM1' }, env);
  const pago = JSON.parse(PEDIDOS.dados.get(`pedido:${numero}`));
  assert.equal(pago.status, 'pago');
  assert.deepEqual([pago.printful.ok, pago.printful.id, pago.printful.confirmado], [true, 9876, false]);
  const enviado = JSON.parse(chamadas.find((c) => c.url.endsWith('/orders')).opcoes.body);
  assert.equal(enviado.external_id, numero);
  assert.equal(enviado.shipping, 'STANDARD');
  assert.deepEqual(enviado.items.map((i) => [i.external_variant_id, i.quantity]), [[v.id, 1]]);
  const aviso = chamadas.find((c) => c.url.endsWith('/webhooks'));
  const urlAviso = JSON.parse(aviso.opcoes.body).url;
  // Aviso sem o segredo é recusado.
  assert.equal((await chamar('/api/webhook/printful', { type: 'package_shipped' }, env)).status, 400);
  // A Printful despachou.
  await servidor.fetch(new Request(urlAviso, { method: 'POST', body: JSON.stringify({ type: 'package_shipped', data: { order: { external_id: numero }, shipment: { tracking_number: 'PT123', carrier: 'DHL', tracking_url: 'https://dhl/PT123' } } }) }), env);
  const final = JSON.parse(PEDIDOS.dados.get(`pedido:${numero}`));
  assert.deepEqual([final.status, final.rastreio, final.linkRastreio], ['enviado', 'PT123', 'https://dhl/PT123']);
});

test('frete: só os serviços de FRETE_SERVICOS aparecem', async () => {
  simularApis({ 'melhorenvio.com.br/api/v2/me/shipment/calculate': [
    { id: 27, name: '.Package Centralizado', price: '15.00', delivery_time: 5, company: { name: 'Jadlog' } },
    { id: 3, name: '.Package', price: '19.00', delivery_time: 5, company: { name: 'Jadlog' } },
    { id: 31, name: 'Express', price: '14.00', delivery_time: 4, company: { name: 'Loggi' } },
  ] });
  const env = { MELHOR_ENVIO_TOKEN: 'tok', CEP_ORIGEM: '35430-205', FRETE_SERVICOS: '1,2,3,4,33' };
  const { opcoes } = await (await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '01310100' } }, env)).json();
  assert.deepEqual(opcoes.map((o) => o.id), ['me-3']);
});

test('gramatura ligada: Oversized preta sem 170 g / 240 g é recusada; com a escolha passa e vai para o nome', async () => {
  const kv = kvFalso();
  const cat = structuredClone(catalogo);
  const rih = cat.produtos.find((p) => p.id === 'camiseta-reign-in-hell');
  rih.gramaturas = true;
  await kv.put('catalogo', JSON.stringify(cat));
  const v = rih.variantes.find((x) => x.valores.includes('M') && x.valores.includes('Oversized')).id;
  const sem = await chamar('/api/frete', { itens: [{ id: rih.id, variante: v, qtd: 1 }], destino: { cep: '30140071' } }, { PEDIDOS: kv });
  assert.equal(sem.status, 400);
  assert.match((await sem.json()).erro, /gramatura/);
  const com = await chamar('/api/frete', { itens: [{ id: rih.id, variante: `${v}~170g`, qtd: 1 }], destino: { cep: '30140071' } }, { PEDIDOS: kv });
  assert.equal(com.status, 200);
  const basica = rih.variantes.find((x) => x.valores.includes('M') && x.valores.includes('Básica')).id;
  const b = await chamar('/api/frete', { itens: [{ id: rih.id, variante: basica, qtd: 1 }], destino: { cep: '30140071' } }, { PEDIDOS: kv });
  assert.equal(b.status, 200);
});
