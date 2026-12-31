import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dadosDoCliente, montarEventoCompra, enviarCompraMeta, rastreioDoCheckout } from '../src/meta.js';

const h = (t) => createHash('sha256').update(t).digest('hex');
const pedido = {
  numero: 'PN-123', moeda: 'BRL', total: 164.9, status: 'pago',
  itens: [{ id: '111', variante: 'a', qtd: 1, preco: 149.9 }, { id: '222', variante: 'b', qtd: 2, preco: 20, precoBrinde: 10 }],
  cliente: { nome: 'João da Silva', email: ' Joao@Email.com ', telefone: '(31) 99871-0000', pais: 'BR', cep: '35430-205', cidade: 'Ponte Nova', estado: 'Minas Gerais' },
  rastreioMeta: { fbp: 'fb.1.1.2', fbc: '', ip: '1.2.3.4', ua: 'UA', url: 'https://suaparanoia.com.br/#/checkout' },
};

test('dados do cliente normalizados e em SHA-256', async () => {
  const d = await dadosDoCliente(pedido.cliente);
  assert.deepEqual(d.em, [h('joao@email.com')]);
  assert.deepEqual(d.ph, [h('5531998710000')]);
  assert.deepEqual(d.fn, [h('joao')]);
  assert.deepEqual(d.ln, [h('silva')]);
  assert.deepEqual(d.ct, [h('pontenova')]);
  assert.deepEqual(d.st, [h('mg')]);
  assert.deepEqual(d.zp, [h('35430205')]);
  assert.deepEqual(d.country, [h('br')]);
});

test('evento Purchase com event_id igual ao do navegador', async () => {
  const e = await montarEventoCompra(pedido, { SITE_URL: 'https://suaparanoia.com.br' });
  assert.equal(e.event_name, 'Purchase');
  assert.equal(e.event_id, 'compra-PN-123');
  assert.equal(e.custom_data.value, 164.9);
  assert.equal(e.custom_data.currency, 'BRL');
  assert.deepEqual(e.custom_data.content_ids, ['111', '222']);
  assert.equal(e.custom_data.num_items, 3);
  assert.equal(e.custom_data.contents[1].item_price, 10);
  assert.equal(e.user_data.client_ip_address, '1.2.3.4');
  assert.equal(e.user_data.fbp, 'fb.1.1.2');
  assert.equal(e.user_data.fbc, undefined);
});

test('sem token não chama a Meta; com token manda uma vez só', async () => {
  const sem = await enviarCompraMeta({ META_PIXEL_ID: '1' }, pedido);
  assert.equal(sem.ok, false);
  const chamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, op) => { chamadas.push([url, JSON.parse(op.body)]); return new Response(JSON.stringify({ events_received: 1 })); };
  try {
    const r = await enviarCompraMeta({ META_PIXEL_ID: '1162506099928405', META_CAPI_TOKEN: 'tok' }, pedido);
    assert.equal(r.ok, true);
    assert.match(chamadas[0][0], /graph\.facebook\.com\/v\d+\.\d\/1162506099928405\/events\?access_token=tok/);
    assert.equal(chamadas[0][1].data[0].event_name, 'Purchase');
    assert.equal(await enviarCompraMeta({ META_PIXEL_ID: '1', META_CAPI_TOKEN: 'tok' }, { ...pedido, meta: { compra: r } }), null);
    assert.equal(chamadas.length, 1);
  } finally { globalThis.fetch = original; }
});

test('rastreio do checkout pega IP e cookies', () => {
  const req = new Request('https://x/api/checkout', { headers: { 'CF-Connecting-IP': '9.9.9.9', 'User-Agent': 'Safari' } });
  const r = rastreioDoCheckout(req, { meta: { fbp: 'fb.1.2.3', fbc: 'fb.1.2.abc', url: 'https://suaparanoia.com.br/' } });
  assert.deepEqual(r, { fbp: 'fb.1.2.3', fbc: 'fb.1.2.abc', url: 'https://suaparanoia.com.br/', ip: '9.9.9.9', ua: 'Safari' });
});
