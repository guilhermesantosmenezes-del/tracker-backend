// Testes da revisão de QA: versão pequena das fotos do app e conferência do cupom antes do checkout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';

function kvFalso() {
  const dados = new Map();
  return {
    dados,
    async get(k, tipo) { const v = dados.get(k)?.valor; return v && tipo === 'json' ? JSON.parse(v) : v ?? null; },
    async getWithMetadata(k) { const d = dados.get(k); return { value: d?.valor ?? null, metadata: d?.metadata ?? null }; },
    async put(k, valor, opcoes = {}) { dados.set(k, { valor, metadata: opcoes.metadata }); },
    async delete(k) { dados.delete(k); },
    async list({ prefix }) { return { keys: [...dados.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; },
  };
}
const novoEnv = () => ({ PEDIDOS: kvFalso(), ADMIN_SENHA: 'senha-forte-de-teste' });
const chamar = (env, caminho, { metodo = 'GET', corpo, token, tipo = 'application/json' } = {}) =>
  servidor.fetch(new Request(`https://api.teste${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': tipo, Origin: 'https://loja.teste', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : tipo === 'application/json' ? JSON.stringify(corpo) : corpo,
  }), env);
const entrar = async (env) => (await (await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json()).token;

test('versão pequena da foto: servida em -p; sem ela, cai na grande', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const grande = new Uint8Array([0xff, 0xd8, 1, 2, 3, 4]);
  const pequena = new Uint8Array([0xff, 0xd8, 9]);
  const { url } = await (await chamar(env, '/api/painel/imagens', { metodo: 'POST', corpo: grande, token, tipo: 'image/jpeg' })).json();
  const id = url.split('/api/img/')[1];
  // Antes de mandar a pequena, -p devolve a grande.
  assert.deepEqual(new Uint8Array(await (await chamar(env, `/api/img/${id}-p`)).arrayBuffer()), grande);
  const r = await chamar(env, `/api/painel/imagens?de=${id}`, { metodo: 'POST', corpo: pequena, token, tipo: 'image/jpeg' });
  assert.equal((await r.json()).url, `${url}-p`);
  assert.deepEqual(new Uint8Array(await (await chamar(env, `/api/img/${id}-p`)).arrayBuffer()), pequena);
  assert.deepEqual(new Uint8Array(await (await chamar(env, `/api/img/${id}`)).arrayBuffer()), grande);
  // Pequena de uma foto que não existe: recusa.
  assert.equal((await chamar(env, '/api/painel/imagens?de=naoexiste123', { metodo: 'POST', corpo: pequena, token, tipo: 'image/jpeg' })).status, 400);
});

test('cupom de boas-vindas: confere o e-mail antes do checkout', async () => {
  const env = novoEnv();
  let r = await chamar(env, '/api/cupom', { metodo: 'POST', corpo: { codigo: 'BEMVINDO10', email: 'ninguem@exemplo.com' } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).erro, /inscreveu/);
  r = await chamar(env, '/api/cupom', { metodo: 'POST', corpo: { codigo: 'BEMVINDO10', email: '' } });
  assert.match((await r.json()).erro, /e-mail/);
  await chamar(env, '/api/inscricao', { metodo: 'POST', corpo: { email: 'gente@exemplo.com', consentimento: true, oferta: 'primeira-compra', origem: 'popup' } });
  r = await chamar(env, '/api/cupom', { metodo: 'POST', corpo: { codigo: 'bemvindo10', email: 'Gente@Exemplo.com' } });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { codigo: 'BEMVINDO10', tipo: 'percentual', percentual: 10, precoPeca: 0, categorias: ['camiseta', 'manga-longa', 'moletom', 'acessorio'] });
  r = await chamar(env, '/api/cupom', { metodo: 'POST', corpo: { codigo: 'OUTRO', email: 'gente@exemplo.com' } });
  assert.equal(r.status, 400);
});
