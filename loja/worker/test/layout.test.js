// Layout da capa: o app salva banners, textos e cores; a loja lê em /api/catalogo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';
import { normalizarLayout } from '../src/painel.js';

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

test('normalizarLayout limpa links, cores e completa a foto que falta', () => {
  const l = normalizarLayout({
    banners: [
      { celular: 'https://api.teste/api/img/abc12345', link: 'javascript:alert(1)' },
      { computador: 'img/capa/capa-computador.webp', link: '#/c/moletom' },
      { celular: 'ftp://ruim' },
    ],
    titulo: 'Bad Vibes', corTitulo: '#E8C547', corTexto: 'vermelho', segundos: 99,
  });
  assert.equal(l.banners.length, 2);
  assert.equal(l.banners[0].computador, 'https://api.teste/api/img/abc12345');
  assert.equal(l.banners[0].link, '');
  assert.equal(l.banners[1].celular, 'img/capa/capa-computador.webp');
  assert.equal(l.banners[1].link, '#/c/moletom');
  assert.equal(l.corTitulo, '#e8c547');
  assert.equal(l.corTexto, '');
  assert.equal(l.pretoEBranco, true);
  assert.equal(l.segundos, 6);
});

test('app salva o layout, a loja lê, e "voltar ao padrão" apaga', async () => {
  const env = { PEDIDOS: kvFalso(), ADMIN_SENHA: 'senha-forte-de-teste' };
  const { token } = await (await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json();
  assert.equal((await chamar(env, '/api/painel/layout', { metodo: 'PUT', corpo: {} })).status, 401);
  const r = await chamar(env, '/api/painel/layout', { metodo: 'PUT', token, corpo: { titulo: 'Drop novo', banners: [{ celular: 'img/capa/capa-celular.webp' }], pretoEBranco: false } });
  assert.equal(r.status, 200);
  const loja = await (await chamar(env, '/api/catalogo')).json();
  assert.equal(loja.layout.titulo, 'Drop novo');
  assert.equal(loja.layout.pretoEBranco, false);
  await chamar(env, '/api/painel/layout', { metodo: 'PUT', token, corpo: { padrao: true } });
  assert.equal(JSON.parse(env.PEDIDOS.dados.get('catalogo').valor).layout, undefined);
});

test('normalizarLayout guarda a ordem das seções, liga/desliga e completa as que faltam', () => {
  const l = normalizarLayout({ secoes: [
    { id: 'drop', ativo: true, titulo: 'Lista VIP', texto: 'x'.repeat(400), botao: 'Quero' },
    { id: 'capa', ativo: false },
    { id: 'hack', ativo: true },
    { id: 'drop', ativo: false },
  ] });
  assert.deepEqual(l.secoes.map((s) => s.id), ['drop', 'capa', 'embreve', 'letreiro', 'ofertas', 'roupas', 'acessorios', 'modelos', 'instagram']);
  assert.equal(l.secoes[0].titulo, 'Lista VIP');
  assert.equal(l.secoes[0].texto.length, 300);
  assert.equal(l.secoes[1].ativo, false);
  assert.equal(l.secoes[2].ativo, false); // "Em breve" entra escondido
  assert.equal(l.secoes[3].ativo, true);
});

test('normalizarLayout guarda a data do Em breve só no formato certo', () => {
  const ok = normalizarLayout({ secoes: [{ id: 'embreve', ativo: true, data: '2026-12-26T00:00' }] });
  assert.equal(ok.secoes[0].data, '2026-12-26T00:00');
  assert.equal(normalizarLayout({ secoes: [{ id: 'embreve', data: '2026-12-26T10:30:00' }] }).secoes[0].data, '2026-12-26T10:30');
  assert.equal(normalizarLayout({ secoes: [{ id: 'embreve', data: 'amanhã' }] }).secoes[0].data, undefined);
  assert.equal(normalizarLayout({ secoes: [{ id: 'embreve', depois: 'Já no ar' }] }).secoes[0].depois, 'Já no ar');
  assert.deepEqual(normalizarLayout({ secoes: [{ id: 'letreiro', desligadas: ['Doomed', 'Doomed', ''] }] }).secoes[0].desligadas, ['Doomed']);
  const letr = normalizarLayout({ secoes: [{ id: 'letreiro', semNomes: true, extras: ['Drop dia 26', ''] }] }).secoes[0];
  assert.equal(letr.semNomes, true);
  assert.deepEqual(letr.extras, ['Drop dia 26']);
});

test('normalizarLayout guarda cores da marca e a barra de anúncio, recusando valores ruins', () => {
  const l = normalizarLayout({ cores: { destaque: '#C9EB3F', fundo: 'red' }, anuncio: { ativo: true, texto: 'Frete grátis', link: 'javascript:x' } });
  assert.equal(normalizarLayout({}).anuncio.ativo, true);
  assert.equal(normalizarLayout({ anuncio: { ativo: false } }).anuncio.ativo, false);
  assert.deepEqual(l.cores, { destaque: '#c9eb3f', fundo: '' });
  assert.deepEqual(l.anuncio, { ativo: true, texto: 'Frete grátis', link: '' });
});

test('normalizarLayout aceita só as fontes da lista', () => {
  assert.deepEqual(normalizarLayout({ fontes: { titulo: 'metalmania', texto: 'poppins' } }).fontes, { titulo: 'metalmania', texto: 'poppins' });
  assert.deepEqual(normalizarLayout({ fontes: { titulo: 'Comic Sans', texto: '<x>' } }).fontes, { titulo: 'manufacturing', texto: 'atual' });
});

test('e-mails trocam o amarelo pela cor de destaque escolhida no app', async () => {
  const { comCorDaMarca } = await import('../src/emails.js');
  const semCor = kvFalso();
  assert.equal(await comCorDaMarca({ PEDIDOS: semCor }, '<a style="background:#e8c547">x</a>'), '<a style="background:#e8c547">x</a>');
  const comCor = kvFalso();
  await comCor.put('catalogo', JSON.stringify({ produtos: [], regras: {}, layout: { cores: { destaque: '#c9eb3f' } } }));
  assert.equal(await comCorDaMarca({ PEDIDOS: comCor }, '<a style="background:#e8c547">x</a>'), '<a style="background:#c9eb3f">x</a>');
});
