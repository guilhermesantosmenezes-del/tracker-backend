import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comPromocao, percentualPromocao, calcularCarrinho, acharVariante } from '../../site/js/frete-calc.js';
import { avisarQuemEspera } from '../src/estoque.js';

const base = {
  id: 'cam', nome: 'Camiseta', categoria: 'camiseta', preco: 119.9,
  opcoes: [{ nome: 'Modelo', valores: ['Básica', 'Oversized'] }],
  variantes: [{ id: 'b', valores: ['Básica'], preco: 119.9, disponivel: true }, { id: 'o', valores: ['Oversized'], preco: 149.9, disponivel: true }],
};

test('promoção sem percentual: só a tag, preço igual', () => {
  const p = comPromocao({ ...base, promocao: { percentual: 0 } });
  assert.equal(percentualPromocao(p), 0);
  assert.equal(p.variantes[1].preco, 149.9);
  assert.equal(p.variantes[1].preco_original, undefined);
  const comDe = comPromocao({ ...base, promocao: { percentual: 0 }, variantes: [{ ...base.variantes[0], preco_de: 139.9 }, base.variantes[1]] });
  assert.equal(comDe.variantes[0].preco, 119.9);
  assert.equal(comDe.variantes[0].preco_original, 139.9);
  assert.equal(comDe.variantes[1].preco_original, undefined);
});

test('promoção com 20%: preço novo, antigo guardado, carrinho cobra o novo', () => {
  const p = comPromocao({ ...base, promocao: { percentual: 20 } });
  assert.equal(p.variantes[0].preco, 95.9);
  assert.equal(p.variantes[1].preco, 119.9);
  assert.equal(p.variantes[1].preco_original, 149.9);
  assert.equal(p.preco, 95.9);
  assert.strictEqual(comPromocao(p), p, 'não aplica duas vezes');
  const conta = calcularCarrinho({}, [{ produto: p, variante: acharVariante(p, 'o'), qtd: 2 }]);
  assert.equal(conta.subtotal, 239.8);
  assert.equal(base.variantes[1].preco, 149.9, 'não mexe no catálogo original');
});

test('em breve: desligar avisa quem esperava com e-mail de lançamento', async () => {
  const kv = new Map([['espera:cam|b', JSON.stringify([{ email: 'a@b.com' }])]]);
  const enviados = [];
  const env = {
    PEDIDOS: { get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) },
    RESEND_API_KEY: 'x', EMAIL_REMETENTE: 'loja@x.com',
  };
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, init) => { enviados.push(JSON.parse(init.body)); return new Response('{"id":"1"}', { status: 200 }); };
  try {
    const ainda = await avisarQuemEspera(env, { ...base, em_breve: true }, { ...base, em_breve: true });
    assert.equal(ainda.avisados, 0);
    const r = await avisarQuemEspera(env, { ...base, em_breve: true }, base);
    assert.equal(r.avisados, 1);
    assert.match(enviados[0].subject, /^Chegou/);
    assert.equal(kv.has('espera:cam|b'), false);
  } finally { globalThis.fetch = fetchOriginal; }
});

test('ordem: ids viram a ordem do catálogo; os que faltam vão para o fim', async () => {
  const { salvarOrdem } = await import('../src/painel.js');
  const guardado = new Map([['catalogo', JSON.stringify({ regras: {}, produtos: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] })]]);
  const env = { PEDIDOS: { get: async (k, t) => (guardado.has(k) ? (t === 'json' ? JSON.parse(guardado.get(k)) : guardado.get(k)) : null), put: async (k, v) => guardado.set(k, v) } };
  const r = await salvarOrdem(env, { ids: ['c', 'a'] });
  assert.deepEqual(r.ids, ['c', 'a', 'b', 'd']);
  assert.deepEqual(JSON.parse(guardado.get('catalogo')).produtos.map((p) => p.id), ['c', 'a', 'b', 'd']);
});
