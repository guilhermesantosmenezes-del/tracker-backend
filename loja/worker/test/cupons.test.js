// Cupons criados no app: o checkout aceita só os ligados, no prazo, e respeita "uma vez por e-mail".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';
import { conferirCupom, marcarCupomUsado } from '../src/cupons.js';

function kvFalso() {
  const dados = new Map();
  return {
    dados,
    async get(k, tipo) { const v = dados.get(k)?.valor; return v && tipo === 'json' ? JSON.parse(v) : v ?? null; },
    async put(k, valor) { dados.set(k, { valor }); },
    async delete(k) { dados.delete(k); },
    async list({ prefix }) { return { keys: [...dados.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}
const chamar = (env, caminho, { metodo = 'GET', corpo, token } = {}) =>
  servidor.fetch(new Request(`https://api.teste${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Origin: 'https://loja.teste', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  }), env);

test('app cria, desliga e apaga cupom; checkout confere', async () => {
  const env = { PEDIDOS: kvFalso(), ADMIN_SENHA: 'senha-forte-de-teste' };
  const { token } = await (await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json();
  assert.equal((await chamar(env, '/api/painel/cupons')).status, 401);
  const { cupons } = await (await chamar(env, '/api/painel/cupons', { token })).json();
  assert.equal(cupons[0].codigo, 'BEMVINDO10');

  assert.equal((await chamar(env, '/api/painel/cupons/X', { metodo: 'PUT', token, corpo: { percentual: 10 } })).status, 400); // código curto
  assert.equal((await chamar(env, '/api/painel/cupons/BLACK', { metodo: 'PUT', token, corpo: { percentual: 95 } })).status, 400); // % alto
  const r = await chamar(env, '/api/painel/cupons/black 15', { metodo: 'PUT', token, corpo: { percentual: 15, umaVezPorEmail: true } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).cupom.codigo, 'BLACK15');

  assert.equal((await conferirCupom(env, 'black15', 'a@b.com')).percentual, 15);
  await marcarCupomUsado(env, 'a@b.com', 'PN1', 'BLACK15');
  await assert.rejects(conferirCupom(env, 'BLACK15', 'a@b.com'), /já usou/);
  assert.equal((await conferirCupom(env, 'BLACK15', 'c@d.com')).percentual, 15);
  const lista = (await (await chamar(env, '/api/painel/cupons', { token })).json()).cupons;
  assert.equal(lista.find((c) => c.codigo === 'BLACK15').usos, 1);

  await chamar(env, '/api/painel/cupons/BLACK15', { metodo: 'PUT', token, corpo: { percentual: 15, ativo: false } });
  await assert.rejects(conferirCupom(env, 'BLACK15', 'c@d.com'), /inválido/);
  await chamar(env, '/api/painel/cupons/BLACK15', { metodo: 'PUT', token, corpo: { percentual: 15, validoAte: '2020-01-01' } });
  await assert.rejects(conferirCupom(env, 'BLACK15', 'c@d.com'), /venceu/);
  assert.equal((await chamar(env, '/api/painel/cupons/BEMVINDO10', { metodo: 'DELETE', token })).status, 400);
  assert.equal((await chamar(env, '/api/painel/cupons/BLACK15', { metodo: 'DELETE', token })).status, 200);
  await assert.rejects(conferirCupom(env, 'BLACK15', 'c@d.com'), /inválido/);
  // BEMVINDO10 continua só para inscritos
  await assert.rejects(conferirCupom(env, 'BEMVINDO10', 'c@d.com'), /inscreveu/);
});

test('app salva cupom "cada peça sai a" com categorias', async () => {
  const env = { PEDIDOS: kvFalso(), ADMIN_SENHA: 'senha-forte-de-teste' };
  const { token } = await (await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json();
  assert.equal((await chamar(env, '/api/painel/cupons/PECA', { metodo: 'PUT', token, corpo: { tipoDesconto: 'preco_peca', precoPeca: 0 } })).status, 400);
  assert.equal((await chamar(env, '/api/painel/cupons/PECA', { metodo: 'PUT', token, corpo: { tipoDesconto: 'preco_peca', precoPeca: 79.9, categorias: [] } })).status, 400);
  const r = await chamar(env, '/api/painel/cupons/PECA', { metodo: 'PUT', token, corpo: { tipoDesconto: 'preco_peca', precoPeca: '79.9', categorias: ['camiseta', 'xyz'] } });
  assert.equal(r.status, 200);
  const regra = await conferirCupom(env, 'PECA', 'a@b.com');
  assert.deepEqual(regra, { tipo: 'preco_peca', precoPeca: 79.9, percentual: 0, categorias: ['camiseta'] });
  // o cupom da lista de e-mails continua em %
  assert.equal((await chamar(env, '/api/painel/cupons/BEMVINDO10', { metodo: 'PUT', token, corpo: { tipoDesconto: 'preco_peca', precoPeca: 50 } })).status, 400);
});
