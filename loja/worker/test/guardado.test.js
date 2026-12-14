// Pedidos e afins no D1 (100 mil gravações/dia) com a mesma cara do KV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { kvEmD1 } from '../src/guardado.js';
import servidor from '../src/index.js';

function d1Falso() {
  const db = new DatabaseSync(':memory:');
  const preparar = (sql) => {
    const montar = (args) => ({
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async run() { db.prepare(sql).run(...args); return { success: true }; },
    });
    return { ...montar([]), bind: (...args) => montar(args) };
  };
  return { db, prepare: preparar, async batch(lista) { const r = []; for (const p of lista) r.push(await p.all()); return r; } };
}
function kvFalso() {
  const dados = new Map();
  let gravacoes = 0;
  return {
    dados, gravacoes: () => gravacoes,
    async get(k, tipo) { const v = dados.get(k)?.valor; return v != null && (tipo === 'json' || tipo?.type === 'json') ? JSON.parse(v) : v ?? null; },
    async getWithMetadata(k, tipo) { return { value: await this.get(k, tipo), metadata: dados.get(k)?.metadata ?? null }; },
    async put(k, valor, o = {}) { gravacoes++; dados.set(k, { valor, metadata: o.metadata }); },
    async delete(k) { gravacoes++; dados.delete(k); },
    async list({ prefix }) { return { keys: [...dados.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}

test('grava e lê texto, json, binário com metadata, lista e apaga sem tocar no KV', async () => {
  const kv = kvFalso();
  const g = kvEmD1(kv, d1Falso());
  await g.put('pedido:2', JSON.stringify({ id: 2 }));
  await g.put('pedido:1', JSON.stringify({ id: 1 }));
  await g.put('cliente:a', 'x');
  assert.deepEqual(await g.get('pedido:1', 'json'), { id: 1 });
  assert.deepEqual(await g.get('pedido:1', { type: 'json' }), { id: 1 });
  assert.equal(await g.get('cliente:a'), 'x');
  const foto = new Uint8Array([1, 2, 3, 250]);
  await g.put('img:f', foto.buffer, { metadata: { tipo: 'image/webp' } });
  const { value, metadata } = await g.getWithMetadata('img:f', 'arrayBuffer');
  assert.deepEqual([...new Uint8Array(value)], [1, 2, 3, 250]);
  assert.deepEqual(metadata, { tipo: 'image/webp' });
  const l = await g.list({ prefix: 'pedido:' });
  assert.deepEqual(l.keys.map((k) => k.name), ['pedido:1', 'pedido:2']);
  assert.equal(l.list_complete, true);
  await g.delete('pedido:1');
  assert.equal(await g.get('pedido:1'), null);
  assert.deepEqual((await g.list({ prefix: 'pedido:' })).keys.map((k) => k.name), ['pedido:2']);
  assert.equal(kv.gravacoes(), 0);
});

test('o que ainda está só no KV antigo continua sendo lido; apagado não volta', async () => {
  const kv = kvFalso();
  kv.dados.set('pedido:velho', { valor: JSON.stringify({ id: 'velho' }) });
  const g = kvEmD1(kv, d1Falso());
  assert.deepEqual(await g.get('pedido:velho', 'json'), { id: 'velho' });
  await g.delete('pedido:velho');
  assert.equal(await g.get('pedido:velho', 'json'), null);
});

test('lista em páginas e respeita a validade', async () => {
  const g = kvEmD1(kvFalso(), d1Falso());
  for (let i = 0; i < 5; i++) await g.put(`carrinho:${i}`, '{}');
  await g.put('carrinho:vencido', '{}', { expiration: Math.floor(Date.now() / 1000) - 10 });
  const p1 = await g.list({ prefix: 'carrinho:', limit: 3 });
  assert.equal(p1.keys.length, 3);
  assert.equal(p1.list_complete, false);
  const p2 = await g.list({ prefix: 'carrinho:', limit: 3, cursor: p1.cursor });
  assert.deepEqual(p2.keys.map((k) => k.name), ['carrinho:3', 'carrinho:4']);
  assert.equal(await g.get('carrinho:vencido'), null);
});

test('com GUARDAR_EM_D1 o app grava no D1 e não no KV', async () => {
  const kv = kvFalso();
  const env = { PEDIDOS: kv, ACESSOS: d1Falso(), ADMIN_SENHA: 'senha-forte-de-teste', GUARDAR_EM_D1: 'sim' };
  const entrar = await servidor.fetch(new Request('https://api.teste/api/painel/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: env.ADMIN_SENHA }) }), env);
  const { token } = await entrar.json();
  const r = await servidor.fetch(new Request('https://api.teste/api/painel/cupons/TESTE20', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ percentual: 20, ativo: true }) }), env);
  assert.equal(r.status, 200);
  const w = await servidor.fetch(new Request('https://api.teste/api/painel/widget', { headers: { Authorization: `Bearer ${token}` } }), env);
  assert.equal(w.status, 200);
  assert.equal(kv.gravacoes(), 0);
  const linhas = env.ACESSOS.db.prepare('SELECT chave FROM guardado ORDER BY chave').all().map((x) => x.chave);
  assert.ok(linhas.includes('cupons'));
  assert.ok(linhas.includes('widget-token'));
});

test('pagamento aprovado sem pedido guardado vira pedido', async () => {
  const { pedidoDoPagamento } = await import('../src/index.js');
  const p = pedidoDoPagamento({ external_reference: 'PN1', transaction_amount: 119.9, currency_id: 'BRL', payer: { email: 'a@b.com', first_name: 'Ana' }, additional_info: { items: [{ id: 'camiseta-x', title: 'Camiseta X', quantity: '1', unit_price: '119.9' }] } });
  assert.equal(p.numero, 'PN1');
  assert.equal(p.total, 119.9);
  assert.deepEqual(p.itens[0], { id: 'camiseta-x', variante: '', nome: 'Camiseta X', qtd: 1, preco: 119.9 });
  assert.equal(p.cliente.email, 'a@b.com');
});
