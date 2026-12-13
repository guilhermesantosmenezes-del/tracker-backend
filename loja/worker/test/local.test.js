// Cidade e país dos visitantes: gravados a cada página (Cloudflare, sem IP) e recuperados do cadastro para as visitas antigas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import servidor from '../src/index.js';

// D1 de mentira em cima do SQLite do Node (mesma linguagem SQL).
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
  return {
    dados,
    async get(k, tipo) { const v = dados.get(k)?.valor; return v && tipo === 'json' ? JSON.parse(v) : v ?? null; },
    async put(k, valor) { dados.set(k, { valor }); },
    async delete(k) { dados.delete(k); },
    async list({ prefix }) { return { keys: [...dados.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}
const chamar = (env, caminho, { metodo = 'GET', corpo, token, cf } = {}) => {
  const req = new Request(`https://api.teste${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Origin: 'https://loja.teste', 'User-Agent': 'Mozilla/5.0 (iPhone)', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  if (cf) Object.defineProperty(req, 'cf', { value: cf });
  return servidor.fetch(req, env);
};

test('visita nova grava cidade; visita antiga sem cidade usa o cadastro; Acessos lista cidades', async () => {
  const env = { PEDIDOS: kvFalso(), ACESSOS: d1Falso(), ADMIN_SENHA: 'senha-forte-de-teste' };
  const { token } = await (await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json();
  // visitante 1: visita de hoje, com cidade do Cloudflare
  await chamar(env, '/api/visita', { metodo: 'POST', corpo: { p: '/', s: 'visitaaaa1', v: 'fixoaaaa1' }, cf: { country: 'BR', city: 'Ponte Nova', regionCode: 'MG' } });
  // visitante 2: visita antiga (sem cidade) de quem tem conta
  await chamar(env, '/api/visita', { metodo: 'POST', corpo: { p: '/', s: 'visitabbb2', v: 'fixobbbb2' }, cf: { country: 'BR' } });
  env.ACESSOS.db.prepare("UPDATE visitantes SET nome = 'Ana', email = 'ana@teste.com' WHERE id = 'fixobbbb2'").run();
  env.PEDIDOS.dados.set('cliente:ana@teste.com', { valor: JSON.stringify({ nome: 'Ana', email: 'ana@teste.com', cidade: 'Curitiba', estado: 'PR' }) });
  // visitante 3: sem cidade e sem cadastro
  await chamar(env, '/api/visita', { metodo: 'POST', corpo: { p: '/', s: 'visitaccc3', v: 'fixocccc3' }, cf: { country: 'PT' } });

  const { visitantes } = await (await chamar(env, '/api/painel/visitantes', { token })).json();
  const por = Object.fromEntries(visitantes.map((v) => [v.numero, v]));
  assert.deepEqual(por[1].local, { cidade: 'Ponte Nova', regiao: 'MG', pais: 'BR', de: 'visita' });
  assert.deepEqual(por[2].local, { cidade: 'Curitiba', regiao: 'PR', pais: 'BR', de: 'cadastro' });
  assert.equal(por[3].local, null);
  assert.equal(por[3].pais, 'PT');

  const h = await (await chamar(env, '/api/painel/visitante/2', { token })).json();
  assert.equal(h.local.cidade, 'Curitiba');
  const a = await (await chamar(env, '/api/painel/acessos?dias=7', { token })).json();
  assert.deepEqual(a.cidades, [{ nome: 'Ponte Nova-MG', pessoas: 1 }]);
  assert.equal(a.semCidade, 2);
  const c = await (await chamar(env, '/api/painel/caminhos?horas=24', { token })).json();
  assert.equal(c.visitas.find((v) => v.numero === 1).local.cidade, 'Ponte Nova');
});

test('quem sai e volta ao site conta como entrada nova (e avisa de novo)', async () => {
  const env = { PEDIDOS: kvFalso(), ACESSOS: d1Falso(), ADMIN_SENHA: 'senha-forte-de-teste' };
  const paginas = () => env.ACESSOS.db.prepare("SELECT COUNT(*) AS n FROM visitas WHERE visita = 'visitavolta1' AND tipo = 'pagina'").get().n;
  const enviar = (t) => chamar(env, '/api/visita', { metodo: 'POST', corpo: { p: '/', s: 'visitavolta1', v: 'fixovolta01', t } });
  await enviar();
  assert.equal(paginas(), 1);
  await enviar('ping');
  assert.equal(paginas(), 1);
  // saiu e voltou em poucos segundos (recarregou a página): não conta
  await enviar('saiu');
  await enviar('ping');
  assert.equal(paginas(), 1);
  // saiu e voltou depois de 1 minuto: conta de novo
  await enviar('saiu');
  env.ACESSOS.db.prepare("UPDATE visitas SET quando = quando - 60000, ate = ate - 60000").run();
  await enviar('ping');
  assert.equal(paginas(), 2);
  await enviar('ping');
  assert.equal(paginas(), 2);
});
