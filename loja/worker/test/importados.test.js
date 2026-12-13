// Clientes trazidos da Nuvemshop: criam a senha com o mesmo e-mail e veem os pedidos antigos; o app lista os contatos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';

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

function envComImportados() {
  const env = { PEDIDOS: kvFalso(), ADMIN_SENHA: 'senha-forte-de-teste' };
  const put = (k, v) => env.PEDIDOS.dados.set(k, { valor: JSON.stringify(v) });
  put('cliente:ana@teste.com', { nome: 'Ana Antiga', email: 'ana@teste.com', telefone: '31999990000', cidade: 'Ponte Nova', estado: 'MG', criadoEm: '2026-03-01T03:00:00.000Z', importado: true, origem: 'nuvemshop', marketing: true });
  put('cliente:beto@teste.com', { nome: 'Beto', email: 'beto@teste.com', criadoEm: '2026-03-01T03:00:00.000Z', importado: true, origem: 'nuvemshop', marketing: false });
  put('pedido:NS101', { numero: 'NS101', criadoEm: '2026-04-11T19:13:29.000Z', status: 'entregue', moeda: 'BRL', itens: [{ id: 'x', nome: 'Camiseta', qtd: 1, preco: 110 }], subtotal: 110, descontos: 0, frete: { nome: 'Loggi', preco: 14.03 }, total: 124.03, cliente: { nome: 'Ana Antiga', email: 'ana@teste.com', cidade: 'Ponte Nova', estado: 'MG' }, origem: 'nuvemshop' });
  put('pedidos-email:ana@teste.com', ['NS101']);
  put('pedido:PN1', { numero: 'PN1', criadoEm: '2026-12-13T10:00:00.000Z', status: 'pago', moeda: 'BRL', itens: [], total: 50, cliente: { nome: 'Caio Sem Conta', email: 'caio@teste.com', telefone: '11988887777', cidade: 'SP', estado: 'SP' } });
  put('inscrito:beto@teste.com', { email: 'beto@teste.com', criadoEm: '2026-12-01T00:00:00.000Z', ofertas: [], consentimentos: [] });
  return env;
}

test('cliente importado sem senha: entrar explica, criar conta com o mesmo e-mail guarda os dados e mostra o pedido antigo', async () => {
  const env = envComImportados();
  const sem = await chamar(env, '/api/conta/entrar', { metodo: 'POST', corpo: { email: 'ana@teste.com', senha: 'qualquer-coisa' } });
  assert.equal(sem.status, 401);
  assert.match((await sem.json()).erro, /Criar conta/);
  const criar = await chamar(env, '/api/conta/criar', { metodo: 'POST', corpo: { nome: 'Ana Nova', email: 'ANA@teste.com', senha: 'senha-boa-123' } });
  assert.equal(criar.status, 200);
  const { token } = await criar.json();
  const conta = await (await chamar(env, '/api/conta', { token })).json();
  assert.equal(conta.nome, 'Ana Antiga');
  assert.deepEqual(conta.pedidos.map((p) => p.numero), ['NS101']);
  const guardado = JSON.parse(env.PEDIDOS.dados.get('cliente:ana@teste.com').valor);
  assert.equal(guardado.marketing, true);
  assert.equal(guardado.cidade, 'Ponte Nova');
  // depois de criada a senha, ninguém cria de novo por cima
  assert.equal((await chamar(env, '/api/conta/criar', { metodo: 'POST', corpo: { nome: 'Intruso', email: 'ana@teste.com', senha: 'outra-senha-123' } })).status, 400);
  assert.equal((await chamar(env, '/api/conta/entrar', { metodo: 'POST', corpo: { email: 'ana@teste.com', senha: 'senha-boa-123' } })).status, 200);
});

test('lista de contatos do app junta contas, quem comprou sem conta e a lista de e-mails', async () => {
  const env = envComImportados();
  const { token } = await (await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json();
  assert.equal((await chamar(env, '/api/painel/clientes')).status, 401);
  const { clientes } = await (await chamar(env, '/api/painel/clientes', { token })).json();
  const por = Object.fromEntries(clientes.map((c) => [c.email, c]));
  assert.deepEqual(Object.keys(por).sort(), ['ana@teste.com', 'beto@teste.com', 'caio@teste.com']);
  assert.equal(clientes[0].email, 'ana@teste.com'); // quem gastou mais primeiro
  assert.equal(por['ana@teste.com'].totalGasto, 124.03);
  assert.equal(por['ana@teste.com'].marketing, true);
  assert.equal(por['ana@teste.com'].entra, 'ainda não entrou');
  assert.equal(por['beto@teste.com'].marketing, true); // entrou na lista de e-mails da loja
  assert.equal(por['caio@teste.com'].conta, false);
  assert.equal(por['caio@teste.com'].telefone, '11988887777');
});
