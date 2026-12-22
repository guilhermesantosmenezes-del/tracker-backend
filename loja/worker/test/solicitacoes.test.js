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
  globalThis.fetch = async (url, op = {}) => {
    chamadas.push({ url: String(url), corpo: op.body ? JSON.parse(op.body) : null });
    if (String(url).includes('debug_token')) return Response.json({ data: { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['WABA1'] }] } });
    if (String(url).includes('/phone_numbers')) return Response.json({ data: [{ id: 'NUM1' }] });
    return Response.json({ ok: true });
  };
  try {
    const env = ambiente('entregue', { WHATSAPP_TOKEN: 'tokenx', WHATSAPP_AVISOS: '5531998717209' });
    const r = await criarSolicitacao(env, 'ana@x.com', { numero: 'PN1', tipo: 'troca', motivo: 'Ficou pequena, quero G' });
    assert.equal(r.ok, true);
    const salvo = JSON.parse(env.PEDIDOS.m.get('pedido:PN1'));
    assert.equal(salvo.solicitacoes[0].motivo, 'Ficou pequena, quero G');
    assert.equal(salvo.solicitacoes[0].avisos.whatsapp, true);
    const zap = chamadas.find((c) => c.url.endsWith('/NUM1/messages'));
    assert.equal(zap.corpo.to, '5531998717209');
    assert.equal(zap.corpo.template.name, 'aviso_troca_devolucao');
    assert.deepEqual(zap.corpo.template.components[0].parameters.map((p) => p.text), ['troca', 'PN1', 'Ana', 'Ficou pequena, quero G']);
    await assert.rejects(criarSolicitacao(env, 'ana@x.com', { numero: 'PN1', tipo: 'troca', motivo: 'De novo a mesma coisa' }), /já pediu/);
  } finally { globalThis.fetch = original; }
});

test('texto do aviso tem número do pedido e motivo', () => {
  const t = textoDoAviso(pedido('pago'), { tipo: 'devolucao', motivo: 'Desisti da compra' });
  assert.match(t, /Devolução/); assert.match(t, /PN1/); assert.match(t, /Desisti da compra/);
});

test('parâmetro do WhatsApp sem quebra de linha', async () => {
  const { limparParametro } = await import('../src/whatsapp.js');
  assert.equal(limparParametro('a\n\nb     c'), 'a b c');
  assert.equal(limparParametro(''), '-');
});
