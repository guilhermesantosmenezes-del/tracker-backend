// Testes do servidor sem internet: Melhor Envio, Mercado Pago e PayPal são simulados.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';

function kvFalso() {
  const dados = new Map();
  return {
    dados,
    async get(k, tipo) { const v = dados.get(k); return v && tipo === 'json' ? JSON.parse(v) : v ?? null; },
    async put(k, v) { dados.set(k, v); },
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

const itens = [{ id: 'nma', tamanho: 'G', qtd: 2 }];
const clienteBR = { nome: 'Maria Teste', email: 'maria@exemplo.com', pais: 'BR', cep: '30140-071', endereco: 'Rua A, 10', cidade: 'Belo Horizonte', estado: 'MG' };
const clienteUS = { nome: 'John Test', email: 'john@example.com', pais: 'US', cep: '10001', endereco: '5th Ave 1', cidade: 'New York' };

beforeEach(() => simularApis({}));

test('modo demonstração: frete por tabela no Brasil', async () => {
  const r = await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '30140071' } }, {});
  const { opcoes } = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(opcoes.map((o) => o.id), ['pac', 'sedex']);
  assert.equal(opcoes[0].preco, 22.9); // sudeste 19,90 + 1 item extra 3,00
});

test('CEP errado dá mensagem clara', async () => {
  const r = await chamar('/api/frete', { itens, destino: { pais: 'BR', cep: '123' } }, {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /CEP inválido/);
});

test('produto sem tamanho é recusado', async () => {
  const r = await chamar('/api/frete', { itens: [{ id: 'nma', qtd: 1 }], destino: { cep: '30140071' } }, {});
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /tamanho/);
});

test('frete internacional por zona, em dólar', async () => {
  const r = await chamar('/api/frete', { itens, destino: { pais: 'PT' } }, {});
  const { opcoes } = await r.json();
  assert.equal(opcoes[0].moeda, 'USD');
  assert.equal(opcoes[0].preco, 30); // europa 26 + 1 extra 4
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
  assert.deepEqual(opcoes.map((o) => [o.id, o.preco]), [['me-1', 23.45], ['me-2', 41.1]]);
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
  assert.equal(preferencia.items[0].unit_price, 129.9);
  assert.equal(preferencia.items[0].title, 'Negative Mental Attitude (tam. G)');
  assert.equal(preferencia.shipments.cost, 22.9);
  assert.equal(dados.total, 282.7);
  const salvo = JSON.parse([...PEDIDOS.dados.values()][0]);
  assert.equal(salvo.cliente.cidade, 'Belo Horizonte');
  assert.equal(salvo.status, 'aguardando pagamento');
});

test('aviso do Mercado Pago marca o pedido como pago', async () => {
  const PEDIDOS = kvFalso();
  await PEDIDOS.put('pedido:PN1', JSON.stringify({ numero: 'PN1', status: 'aguardando pagamento', criadoEm: 'x' }));
  simularApis({ 'api.mercadopago.com/v1/payments/999': { status: 'approved', external_reference: 'PN1', payment_type_id: 'bank_transfer' } });
  const r = await chamar('/api/webhook/mercadopago', { type: 'payment', data: { id: '999' } }, { MERCADOPAGO_ACCESS_TOKEN: 'mp', PEDIDOS });
  assert.equal(r.status, 200);
  assert.equal((await PEDIDOS.get('pedido:PN1', 'json')).status, 'pago');
});

test('checkout internacional cria ordem no PayPal em dólar', async () => {
  simularApis({
    '/v1/oauth2/token': { access_token: 'pp' },
    '/v2/checkout/orders': { id: 'ORDEM123', links: [{ rel: 'approve', href: 'https://paypal.teste/aprovar' }] },
  });
  const env = { PAYPAL_CLIENT_ID: 'a', PAYPAL_SECRET: 'b', PAYPAL_SANDBOX: 'sim', SITE_URL: 'https://loja.teste' };
  const r = await chamar('/api/checkout', { itens, freteId: 'int-america_do_norte', cliente: clienteUS }, env);
  const dados = await r.json();
  assert.equal(r.status, 200, JSON.stringify(dados));
  assert.equal(dados.urlPagamento, 'https://paypal.teste/aprovar');
  assert.equal(dados.moeda, 'USD');
  const ordem = JSON.parse(chamadas[1].opcoes.body);
  assert.equal(ordem.purchase_units[0].amount.value, '92.00'); // 2 × 32 + 24 + 4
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
