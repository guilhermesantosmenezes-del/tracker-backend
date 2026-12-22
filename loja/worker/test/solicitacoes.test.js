import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSolicitacao, podeSolicitar, textoDoAviso } from '../src/solicitacoes.js';

function kv(dados) {
  const m = new Map(Object.entries(dados).map(([k, v]) => [k, JSON.stringify(v)]));
  return { m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } };
}
const pedido = (status) => ({ numero: 'PN1', status, cliente: { nome: 'Ana', email: 'ana@x.com', telefone: '31999' }, itens: [{ qtd: 1, nome: 'Camiseta' }] });
const ambiente = (status, extra = {}) => ({ PEDIDOS: kv({ 'pedidos-email:ana@x.com': ['PN1'], 'pedido:PN1': pedido(status) }), ...extra });

test('devolução desativada depois de enviado; troca continua', () => {
  assert.equal(podeSolicitar(pedido('embalado'), 'devolucao'), true);
  assert.equal(podeSolicitar(pedido('enviado'), 'devolucao'), false);
  assert.equal(podeSolicitar(pedido('entregue'), 'devolucao'), false);
  assert.equal(podeSolicitar(pedido('entregue'), 'troca'), true);
  assert.equal(podeSolicitar(pedido('aguardando pagamento'), 'troca'), false);
});

test('motivo obrigatório', async () => {
  await assert.rejects(criarSolicitacao(ambiente('pago'), 'ana@x.com', { numero: 'PN1', tipo: 'troca', motivo: '  ' }), /motivo/);
});

test('recusa devolução de pedido enviado e pedido de outra conta', async () => {
  await assert.rejects(criarSolicitacao(ambiente('enviado'), 'ana@x.com', { numero: 'PN1', tipo: 'devolucao', motivo: 'Não serviu de jeito nenhum' }), /enviado/);
  await assert.rejects(criarSolicitacao(ambiente('pago'), 'bia@x.com', { numero: 'PN1', tipo: 'troca', motivo: 'Ficou pequena demais' }), /não encontrado/);
});

test('troca salva no pedido, avisa por WhatsApp e não repete', async () => {
  const chamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => { chamadas.push(String(url)); return new Response('ok'); };
  try {
    const env = ambiente('entregue', { CALLMEBOT_APIKEY: 'k', WHATSAPP_AVISOS: '5531998717209' });
    const r = await criarSolicitacao(env, 'ana@x.com', { numero: 'PN1', tipo: 'troca', motivo: 'Ficou pequena, quero G' });
    assert.equal(r.ok, true);
    const salvo = JSON.parse(env.PEDIDOS.m.get('pedido:PN1'));
    assert.equal(salvo.solicitacoes[0].motivo, 'Ficou pequena, quero G');
    assert.equal(salvo.solicitacoes[0].avisos.whatsapp, true);
    const zap = chamadas.find((u) => u.includes('callmebot'));
    assert.match(decodeURIComponent(zap), /Pedido: PN1[\s\S]*Motivo: Ficou pequena, quero G/);
    await assert.rejects(criarSolicitacao(env, 'ana@x.com', { numero: 'PN1', tipo: 'troca', motivo: 'De novo a mesma coisa' }), /já pediu/);
  } finally { globalThis.fetch = original; }
});

test('texto do aviso tem número do pedido e motivo', () => {
  const t = textoDoAviso(pedido('pago'), { tipo: 'devolucao', motivo: 'Desisti da compra' });
  assert.match(t, /Devolução/); assert.match(t, /PN1/); assert.match(t, /Desisti da compra/);
});
