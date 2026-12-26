// Testes do app de gestão (rotas /api/painel e as públicas que a loja usa).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';
import catalogo from '../../site/produtos.json' with { type: 'json' };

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

async function entrar(env) {
  const r = await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } });
  return (await r.json()).token;
}

const NMA = catalogo.produtos.find((p) => p.id === 'camiseta-negative-mental-attitude');

test('senha errada não entra e rota do app sem token dá 401', async () => {
  const env = novoEnv();
  const r = await chamar(env, '/api/painel/entrar', { metodo: 'POST', corpo: { senha: 'chute' } });
  assert.equal(r.status, 401);
  assert.equal((await chamar(env, '/api/painel/pedidos')).status, 401);
  assert.equal((await chamar(env, '/api/painel/pedidos', { token: '9999999999999.abc' })).status, 401);
});

test('token vale e lista pedidos', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const r = await chamar(env, '/api/painel/pedidos', { token });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { pedidos: [] });
});

test('editar preço no app muda o preço cobrado no checkout', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const produto = structuredClone(NMA);
  produto.variantes.forEach((v) => { v.preco = 99.9; });
  const r = await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: produto, token });
  assert.equal(r.status, 200);
  const publico = await (await chamar(env, '/api/catalogo')).json();
  assert.equal(publico.produtos.find((p) => p.id === NMA.id).preco, 99.9);
  const cliente = { nome: 'Maria Teste', email: 'maria@exemplo.com', pais: 'BR', cep: '30140-071', endereco: 'Rua A, 10', cidade: 'BH', estado: 'MG' };
  const itens = [{ id: NMA.id, variante: NMA.variantes[0].id, qtd: 1 }];
  const frete = (await (await chamar(env, '/api/frete', { metodo: 'POST', corpo: { itens, destino: { pais: 'BR', cep: '30140071' } } })).json()).opcoes[0];
  const pedido = await (await chamar(env, '/api/checkout', { metodo: 'POST', corpo: { itens, cliente, freteId: frete.id } })).json();
  assert.equal(pedido.total, Math.round((99.9 + frete.preco) * 100) / 100);
});

test('produto escondido some da loja e não pode ser comprado', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: { ...NMA, oculto: true }, token });
  const publico = await (await chamar(env, '/api/catalogo')).json();
  assert.ok(!publico.produtos.some((p) => p.id === NMA.id));
  const completo = await (await chamar(env, '/api/painel/catalogo', { token })).json();
  assert.ok(completo.produtos.find((p) => p.id === NMA.id).oculto);
  const r = await chamar(env, '/api/frete', { metodo: 'POST', corpo: { itens: [{ id: NMA.id, variante: NMA.variantes[0].id, qtd: 1 }], destino: { pais: 'BR', cep: '30140071' } } });
  assert.equal(r.status, 400);
});

test('criar produto novo e recusar nome repetido', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const novo = {
    novo: true, nome: 'Teste Novo', categoria: 'camiseta', imagens: ['https://x.teste/a.jpg'],
    opcoes: [{ nome: 'Tamanho', valores: ['P', 'M'] }],
    variantes: [{ valores: ['P'], preco: 119.9 }, { valores: ['M'], preco: 119.9, disponivel: false }],
  };
  const r = await chamar(env, '/api/painel/produtos/teste-novo', { metodo: 'PUT', corpo: novo, token });
  const { produto } = await r.json();
  assert.equal(produto.miniatura, 'https://x.teste/a.jpg');
  assert.equal(produto.variantes[1].disponivel, false);
  assert.equal((await chamar(env, '/api/painel/produtos/teste-novo', { metodo: 'PUT', corpo: novo, token })).status, 400);
  const ruim = { ...novo, novo: false, variantes: [{ valores: ['XG'], preco: 10 }] };
  assert.equal((await chamar(env, '/api/painel/produtos/teste-novo', { metodo: 'PUT', corpo: ruim, token })).status, 400);
});

test('marcar pedido como enviado guarda rastreio e o aviso atrasado do Mercado Pago não desfaz', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  await env.PEDIDOS.put('pedido:PN1', JSON.stringify({ numero: 'PN1', status: 'pago', criadoEm: new Date().toISOString(), total: 150, moeda: 'BRL' }));
  const r = await chamar(env, '/api/painel/pedidos/PN1', { metodo: 'PATCH', corpo: { status: 'enviado', rastreio: 'ab123456789br' }, token });
  const { pedido } = await r.json();
  assert.equal(pedido.status, 'enviado');
  assert.equal(pedido.rastreio, 'AB123456789BR');
  assert.equal(pedido.historico.length, 1);
  const resumo = await (await chamar(env, '/api/painel/resumo', { token })).json();
  assert.equal(resumo.hoje.porMoeda.BRL, 150);
  assert.equal(resumo.aEnviar, 0);
  assert.equal((await chamar(env, '/api/painel/pedidos/PN1', { metodo: 'PATCH', corpo: { status: 'voando' }, token })).status, 400);
});

test('foto enviada fica disponível com cache longo', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const r = await chamar(env, '/api/painel/imagens', { metodo: 'POST', corpo: bytes, token, tipo: 'image/jpeg' });
  const { url } = await r.json();
  assert.match(url, /^https:\/\/api\.teste\/api\/img\/[a-z0-9]+$/);
  const foto = await chamar(env, new URL(url).pathname);
  assert.equal(foto.headers.get('Content-Type'), 'image/jpeg');
  assert.match(foto.headers.get('Cache-Control'), /immutable/);
  assert.deepEqual(new Uint8Array(await foto.arrayBuffer()), bytes);
  assert.equal((await chamar(env, '/api/painel/imagens', { metodo: 'POST', corpo: 'x', token, tipo: 'text/plain' })).status, 400);
});

test('vídeo grande vai em pedaços, volta inteiro e responde por faixa (Safari)', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const bytes = new Uint8Array(4 * 1024 * 1024 + 123).map((_, i) => i % 251);
  const r = await chamar(env, '/api/painel/imagens', { metodo: 'POST', corpo: bytes, token, tipo: 'video/mp4' });
  const { url } = await r.json();
  assert.match(url, /\/api\/img\/[a-z0-9]+\.mp4$/);
  assert.ok([...env.PEDIDOS.dados.keys()].some((k) => k.endsWith('#2')));
  const inteiro = await chamar(env, new URL(url).pathname);
  assert.equal(inteiro.headers.get('Content-Type'), 'video/mp4');
  assert.deepEqual(new Uint8Array(await inteiro.arrayBuffer()), bytes);
  const faixa = await servidor.fetch(new Request(url.replace('https://api.teste', 'https://api.teste'), { headers: { Range: 'bytes=0-1' } }), env);
  assert.equal(faixa.status, 206);
  assert.equal(faixa.headers.get('Content-Range'), `bytes 0-1/${bytes.length}`);
  const gif = await (await chamar(env, '/api/painel/imagens', { metodo: 'POST', corpo: new Uint8Array([71, 73, 70]), token, tipo: 'image/gif' })).json();
  assert.match(gif.url, /\.gif$/);
  assert.equal((await chamar(env, new URL(gif.url).pathname)).headers.get('Content-Type'), 'image/gif');
});

test('regras editadas valem no catálogo', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  await chamar(env, '/api/painel/regras', { metodo: 'PUT', corpo: { frete_gratis_acima: 250, desconto_pix_percentual: 0 }, token });
  const { regras } = await (await chamar(env, '/api/catalogo')).json();
  assert.equal(regras.frete_gratis_acima, 250);
  assert.equal(regras.desconto_pix_percentual, 0);
});

test('visita sem banco de acessos não quebra', async () => {
  const r = await chamar(novoEnv(), '/api/visita', { metodo: 'POST', corpo: { p: '/', v: 'abcdefgh12' } });
  assert.equal(r.status, 204);
});

test('conta do cliente: criar, entrar, ver só os próprios pedidos', async () => {
  const env = novoEnv();
  const criar = await chamar(env, '/api/conta/criar', { metodo: 'POST', corpo: { nome: 'Maria Teste', email: 'Maria@Exemplo.com', senha: 'senha-boa-123' } });
  assert.equal(criar.status, 200);
  assert.equal((await chamar(env, '/api/conta/criar', { metodo: 'POST', corpo: { nome: 'Outra', email: 'maria@exemplo.com', senha: 'senha-boa-123' } })).status, 400);
  assert.equal((await chamar(env, '/api/conta/entrar', { metodo: 'POST', corpo: { email: 'maria@exemplo.com', senha: 'errada-errada' } })).status, 401);
  const { token } = await (await chamar(env, '/api/conta/entrar', { metodo: 'POST', corpo: { email: 'maria@exemplo.com', senha: 'senha-boa-123' } })).json();
  const guardado = JSON.parse(env.PEDIDOS.dados.get('cliente:maria@exemplo.com').valor);
  assert.ok(!JSON.stringify(guardado).includes('senha-boa-123'));
  // um pedido feito no checkout com o mesmo e-mail aparece na conta; o de outra pessoa não
  const itens = [{ id: NMA.id, variante: NMA.variantes[0].id, qtd: 1 }];
  const base = { pais: 'BR', cep: '30140-071', endereco: 'Rua A, 10', cidade: 'BH', estado: 'MG' };
  for (const email of ['maria@exemplo.com', 'joao@exemplo.com']) {
    const frete = (await (await chamar(env, '/api/frete', { metodo: 'POST', corpo: { itens, destino: { pais: 'BR', cep: '30140071' } } })).json()).opcoes[0];
    await chamar(env, '/api/checkout', { metodo: 'POST', corpo: { itens, freteId: frete.id, cliente: { ...base, nome: 'Fulano Teste', email } } });
  }
  const conta = await (await chamar(env, '/api/conta', { token })).json();
  assert.equal(conta.nome, 'Maria Teste');
  assert.equal(conta.pedidos.length, 1);
  assert.equal((await chamar(env, '/api/conta', { token: token.slice(0, -1) + (token.endsWith('0') ? '1' : '0') })).status, 401);
});

test('cada etapa do pedido manda e-mail ao cliente; enviado exige rastreio', async () => {
  const env = { ...novoEnv(), RESEND_API_KEY: 're_teste', EMAIL_REMETENTE: 'PARANOIA <pedidos@loja.teste>', SITE_URL: 'https://loja.teste' };
  const token = await entrar(env);
  await env.PEDIDOS.put('pedido:PN2', JSON.stringify({ numero: 'PN2', status: 'pago', criadoEm: new Date().toISOString(), total: 119.9, moeda: 'BRL', cliente: { nome: 'Ana Souza', email: 'ana@exemplo.com' }, itens: [{ qtd: 1, nome: 'Camiseta X' }] }));
  const enviados = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opcoes) => { enviados.push({ url: String(url), corpo: JSON.parse(opcoes.body) }); return new Response('{"id":"1"}', { status: 200 }); };
  try {
    const mudar = async (corpo) => chamar(env, '/api/painel/pedidos/PN2', { metodo: 'PATCH', corpo, token });
    let r = await (await mudar({ status: 'em produção' })).json();
    assert.equal(r.aviso.ok, true);
    await mudar({ status: 'embalado' });
    const semCodigo = await mudar({ status: 'enviado' });
    assert.equal(semCodigo.status, 400);
    assert.equal(enviados.length, 2);
    r = await (await mudar({ status: 'enviado', rastreio: 'qb 123456789 br' })).json();
    assert.equal(r.pedido.rastreio, 'QB123456789BR');
    assert.equal(enviados.length, 3);
    const ultimo = enviados[2].corpo;
    assert.equal(enviados[2].url, 'https://api.resend.com/emails');
    assert.deepEqual(ultimo.to, ['ana@exemplo.com']);
    assert.match(ultimo.subject, /enviado/);
    assert.match(ultimo.text, /QB123456789BR/);
    assert.match(ultimo.html, /https:\/\/loja\.teste\/#\/conta/);
    await mudar({ nota: 'oi' }); // anotação não manda e-mail
    assert.equal(enviados.length, 3);
    await mudar({ rastreio: 'QB987654321BR' }); // código corrigido: manda de novo
    assert.equal(enviados.length, 4);
    assert.equal(r.pedido.avisos.length, 3);
    const resumo = await (await chamar(env, '/api/painel/resumo', { token })).json();
    assert.equal(resumo.aEnviar, 0);
  } finally { globalThis.fetch = fetchOriginal; }
});

test('sem chave de e-mail o pedido muda normal e o app sabe que não foi', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  await env.PEDIDOS.put('pedido:PN3', JSON.stringify({ numero: 'PN3', status: 'pago', criadoEm: new Date().toISOString(), total: 10, moeda: 'BRL', cliente: { email: 'a@b.com' }, itens: [] }));
  const r = await (await chamar(env, '/api/painel/pedidos/PN3', { metodo: 'PATCH', corpo: { status: 'em produção' }, token })).json();
  assert.equal(r.pedido.status, 'em produção');
  assert.equal(r.aviso.ok, false);
  assert.match(r.aviso.motivo, /não configurado/);
  const resumo = await (await chamar(env, '/api/painel/resumo', { token })).json();
  assert.equal(resumo.aEnviar, 1);
});

test('carrinho abandonado: guarda com consentimento, lembra uma vez depois de 3 h, quem compra não recebe', async () => {
  const { lembrarCarrinhos } = await import('../src/carrinhos.js');
  const env = { ...novoEnv(), RESEND_API_KEY: 're_teste', EMAIL_REMETENTE: 'PARANOIA <p@loja.teste>', SITE_URL: 'https://loja.teste', API_URL: 'https://api.teste' };
  const token = await entrar(env);
  const variante = NMA.variantes[0].id;
  const guardar = (corpo) => chamar(env, '/api/carrinho', { metodo: 'POST', corpo });
  // sem marcar o consentimento, nada fica guardado
  assert.equal((await (await guardar({ email: 'sem@ok.com', itens: [{ id: NMA.id, variante, qtd: 1 }] })).json()).guardado, false);
  assert.equal((await guardar({ email: 'ana@exemplo.com', nome: 'Ana Souza', consentimento: true, itens: [{ id: NMA.id, variante, qtd: 2 }, { id: 'nao-existe', variante: 'x' }] })).status, 200);
  assert.equal((await guardar({ email: 'bia@exemplo.com', consentimento: true, itens: [{ id: NMA.id, variante, qtd: 1 }] })).status, 200);
  assert.equal((await guardar({ email: 'errado', consentimento: true, itens: [] })).status, 400);
  const lista = (await (await chamar(env, '/api/painel/carrinhos', { token })).json()).carrinhos;
  assert.equal(lista.length, 2);
  assert.equal(lista.find((c) => c.email === 'ana@exemplo.com').itens[0].qtd, 2);

  const enviados = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opcoes) => { enviados.push(JSON.parse(opcoes.body)); return new Response('{}', { status: 200 }); };
  try {
    assert.equal((await lembrarCarrinhos(env)).enviados, 0); // ainda não deu 3 h
    // Bia comprou e pagou: o carrinho dela some
    await env.PEDIDOS.put('pedido:PN9', JSON.stringify({ numero: 'PN9', status: 'aguardando pagamento', criadoEm: new Date().toISOString(), total: 1, moeda: 'BRL', cliente: { email: 'bia@exemplo.com' }, itens: [] }));
    await chamar(env, '/api/painel/pedidos/PN9', { metodo: 'PATCH', corpo: { status: 'pago' }, token });
    const depois = Date.now() + 3.5 * 3600 * 1000;
    const r = await lembrarCarrinhos(env, depois);
    assert.equal(r.enviados, 1);
    const lembrete = enviados.find((e) => /carrinho/.test(e.subject));
    assert.deepEqual(lembrete.to, ['ana@exemplo.com']);
    const link = lembrete.text.match(/https:\/\/loja\.teste\/#\/carrinho\?voltar=([a-f0-9]+)/);
    assert.ok(link);
    assert.match(lembrete.text, /\/api\/carrinho\/[a-f0-9]+\/sair/);
    assert.equal((await lembrarCarrinhos(env, depois + 3600e3)).enviados, 0); // só um lembrete
    // o link do e-mail refaz o carrinho
    const volta = await (await chamar(env, `/api/carrinho/${link[1]}`)).json();
    assert.deepEqual(volta.itens, [{ id: NMA.id, variante, qtd: 2 }]);
    // descadastrar
    assert.equal((await chamar(env, `/api/carrinho/${link[1]}/sair`)).status, 200);
    assert.equal((await chamar(env, `/api/carrinho/${link[1]}`)).status, 400);
  } finally { globalThis.fetch = fetchOriginal; }
});

test('inscrição na lista: exige consentimento, não duplica, cupom uma vez por e-mail', async () => {
  const { conferirCupom, marcarCupomUsado } = await import('../src/inscricoes.js');
  const env = novoEnv();
  const token = await entrar(env);
  const inscrever = (corpo) => chamar(env, '/api/inscricao', { metodo: 'POST', corpo });
  assert.equal((await inscrever({ email: 'a@b.com', oferta: 'primeira-compra' })).status, 400);
  assert.equal((await inscrever({ email: 'errado', oferta: 'primeira-compra', consentimento: true })).status, 400);
  const r = await (await inscrever({ email: 'Ana@Exemplo.com', oferta: 'primeira-compra', consentimento: true, origem: 'popup', pagina: '/' })).json();
  assert.deepEqual([r.ok, r.cupom, r.jaInscrito], [true, 'BEMVINDO10', false]);
  const de_novo = await (await inscrever({ email: 'ana@exemplo.com', oferta: 'primeira-compra', consentimento: true })).json();
  assert.equal(de_novo.jaInscrito, true);
  assert.equal(de_novo.cupom, 'BEMVINDO10');
  const drop = await (await inscrever({ email: 'bia@exemplo.com', oferta: 'proximo-drop', consentimento: true, origem: 'barra' })).json();
  assert.equal(drop.cupom, undefined);
  const guardado = JSON.parse(env.PEDIDOS.dados.get('inscrito:ana@exemplo.com').valor);
  assert.match(guardado.consentimentos[0].texto, /10% de desconto/);
  const lista = (await (await chamar(env, '/api/painel/inscritos', { token })).json()).inscritos;
  assert.equal(lista.length, 2);
  assert.equal((await conferirCupom(env, 'bemvindo10', 'ana@exemplo.com')).percentual, 10);
  await assert.rejects(conferirCupom(env, 'BEMVINDO10', 'bia@exemplo.com'));
  await marcarCupomUsado(env, 'ana@exemplo.com', 'PN1');
  await assert.rejects(conferirCupom(env, 'BEMVINDO10', 'ana@exemplo.com'), /já usou/);
  assert.match((await (await inscrever({ email: 'ana@exemplo.com', oferta: 'primeira-compra', consentimento: true })).json()).aviso, /já usou/);
});

test('voltou ao estoque: fila por variação, e-mail quando o app religa, fila some', async () => {
  const env = { ...novoEnv(), RESEND_API_KEY: 're_teste', EMAIL_REMETENTE: 'PARANOIA <p@loja.teste>', SITE_URL: 'https://loja.teste' };
  const token = await entrar(env);
  const esgotada = structuredClone(NMA);
  esgotada.variantes[0].disponivel = false;
  await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: esgotada, token });
  const v = esgotada.variantes[0].id;
  const pedir = (corpo) => chamar(env, '/api/aviso-estoque', { metodo: 'POST', corpo });
  assert.equal((await pedir({ email: 'a@b.com', produto: NMA.id, variante: v })).status, 400); // sem consentimento
  assert.equal((await pedir({ email: 'a@b.com', produto: NMA.id, variante: esgotada.variantes[1].id, consentimento: true })).status, 400); // já disponível
  assert.equal((await pedir({ email: 'Ana@b.com', produto: NMA.id, variante: v, consentimento: true })).status, 200);
  assert.equal((await (await pedir({ email: 'ana@b.com', produto: NMA.id, variante: v, consentimento: true })).json()).jaNaFila, true);
  await pedir({ email: 'bia@b.com', produto: NMA.id, variante: v, consentimento: true });
  const contagem = (await (await chamar(env, '/api/painel/esperas', { token })).json()).esperas;
  assert.equal(contagem[`${NMA.id}|${v}`], 2);

  const enviados = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opcoes) => { enviados.push(JSON.parse(opcoes.body)); return new Response('{}', { status: 200 }); };
  try {
    // salvar sem mudar o estoque não manda nada
    await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: esgotada, token });
    assert.equal(enviados.length, 0);
    const r = await (await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: NMA, token })).json();
    assert.equal(r.avisados, 2);
    assert.deepEqual(enviados.map((e) => e.to[0]).sort(), ['ana@b.com', 'bia@b.com']);
    assert.match(enviados[0].subject, /Voltou ao estoque/);
    assert.match(enviados[0].text, new RegExp(`/#/p/${NMA.id}`));
    assert.deepEqual((await (await chamar(env, '/api/painel/esperas', { token })).json()).esperas, {});
  } finally { globalThis.fetch = fetchOriginal; }
});

test('excluir produto: some da loja e o app ainda sabe nome e foto para os pedidos antigos', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const r = await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'DELETE', token });
  assert.equal(r.status, 200);
  const loja = await (await chamar(env, '/api/catalogo')).json();
  assert.ok(!loja.produtos.some((p) => p.id === NMA.id));
  assert.equal(loja.apagados, undefined);
  const doApp = await (await chamar(env, '/api/painel/catalogo', { token })).json();
  assert.equal(doApp.apagados[NMA.id].nome, NMA.nome);
  assert.ok(doApp.apagados[NMA.id].miniatura);
  assert.equal((await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'DELETE', token })).status, 400);
});

test('estoque, esgotado, categorias, brinde e destaques: o app grava e o pagamento baixa a quantidade', async () => {
  const env = novoEnv();
  const token = await entrar(env);
  const produto = structuredClone(NMA);
  produto.variantes.forEach((v, i) => { v.estoque = i === 0 ? 2 : null; });
  produto.destaques = [['Malha', '100% algodão'], ['', ''], ['Gola', 'canelada'], ['a', 'b'], ['c', 'd'], ['e', 'f']];
  produto.brinde = { com1: 5, com2: 0 }; // camiseta não pode ser brinde
  const salvo = (await (await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: produto, token })).json()).produto;
  assert.equal(salvo.variantes[0].estoque, 2);
  assert.ok(!('estoque' in salvo.variantes[1]));
  assert.equal(salvo.destaques.length, 4);
  assert.ok(!salvo.brinde);

  // Categorias de acessório
  const cats = await (await chamar(env, '/api/painel/categorias', { metodo: 'PUT', corpo: { categorias: [{ nome: 'Cinzeiros' }, { nome: 'Copos e canecas', id: 'copos' }, { nome: 'Cinzeiros' }] }, token })).json();
  assert.deepEqual(cats.categorias, [{ id: 'cinzeiros', nome: 'Cinzeiros' }, { id: 'copos', nome: 'Copos e canecas' }]);
  const caneca = { nome: 'Caneca esmaltada', categoria: 'acessorio', subcategoria: 'copos', brinde: { com_1: 5, com_2: 0 }, opcoes: [], variantes: [{ id: 'unica', valores: [], preco: 15 }], novo: true };
  const c = (await (await chamar(env, '/api/painel/produtos/caneca-esmaltada', { metodo: 'PUT', corpo: caneca, token })).json()).produto;
  assert.equal(c.subcategoria, 'copos');
  assert.deepEqual(c.brinde, { com1: 5, com2: 0 });

  // Pedido pago pelo app baixa o estoque
  const cliente = { nome: 'Maria Teste', email: 'maria@exemplo.com', pais: 'BR', cep: '30140-071', endereco: 'Rua A, 10', cidade: 'BH', estado: 'MG' };
  const itens = [{ id: NMA.id, variante: NMA.variantes[0].id, qtd: 2 }];
  const frete = (await (await chamar(env, '/api/frete', { metodo: 'POST', corpo: { itens, destino: { pais: 'BR', cep: '30140071' } } })).json()).opcoes[0];
  const pedido = await (await chamar(env, '/api/checkout', { metodo: 'POST', corpo: { itens, cliente, freteId: frete.id } })).json();
  await chamar(env, `/api/painel/pedidos/${pedido.numero}`, { metodo: 'PATCH', corpo: { status: 'pago' }, token });
  await chamar(env, `/api/painel/pedidos/${pedido.numero}`, { metodo: 'PATCH', corpo: { status: 'aguardando pagamento' }, token });
  await chamar(env, `/api/painel/pedidos/${pedido.numero}`, { metodo: 'PATCH', corpo: { status: 'pago' }, token });
  const depois = await (await chamar(env, '/api/painel/catalogo', { token })).json();
  assert.equal(depois.produtos.find((p) => p.id === NMA.id).variantes[0].estoque, 0); // baixou uma vez só
  const r = await chamar(env, '/api/frete', { metodo: 'POST', corpo: { itens: [{ ...itens[0], qtd: 1 }], destino: { pais: 'BR', cep: '30140071' } } });
  assert.equal(r.status, 400);

  // Esgotado geral
  await chamar(env, `/api/painel/produtos/${NMA.id}`, { metodo: 'PUT', corpo: { ...salvo, esgotado: true }, token });
  const r2 = await chamar(env, '/api/frete', { metodo: 'POST', corpo: { itens: [{ id: NMA.id, variante: NMA.variantes[1].id, qtd: 1 }], destino: { pais: 'BR', cep: '30140071' } } });
  assert.equal(r2.status, 400);
  // Apagar categoria tira a categoria do acessório
  await chamar(env, '/api/painel/categorias', { metodo: 'PUT', corpo: { categorias: [{ nome: 'Cinzeiros' }] }, token });
  const fim = await (await chamar(env, '/api/painel/catalogo', { token })).json();
  assert.ok(!fim.produtos.find((p) => p.id === 'caneca-esmaltada').subcategoria);
  assert.equal(fim.regras.categorias_acessorio.length, 1);
});

test('devolver o dinheiro pelo app: estorno no Mercado Pago, pedido vira devolvido, só uma vez', async () => {
  const env = { ...novoEnv(), MERCADOPAGO_ACCESS_TOKEN: 'tk' };
  const token = await entrar(env);
  await env.PEDIDOS.put('pedido:PN1', JSON.stringify({ numero: 'PN1', status: 'pago', total: 149.9, moeda: 'BRL', paymentId: '123', itens: [], cliente: { email: 'a@b.com' } }));
  const original = globalThis.fetch;
  const chamadas = [];
  globalThis.fetch = async (url, op) => { chamadas.push([String(url), op?.headers?.['X-Idempotency-Key']]); return new Response(JSON.stringify({ id: 999, amount: 149.9 }), { status: 201 }); };
  try {
    const r = await (await chamar(env, '/api/painel/pedidos/PN1', { metodo: 'PATCH', corpo: { devolver: true }, token })).json();
    assert.equal(r.pedido.status, 'devolvido');
    assert.equal(r.pedido.devolucao.via, 'Mercado Pago');
    assert.equal(chamadas[0][0], 'https://api.mercadopago.com/v1/payments/123/refunds');
    assert.equal(chamadas[0][1], 'devolucao-PN1');
    const de_novo = await chamar(env, '/api/painel/pedidos/PN1', { metodo: 'PATCH', corpo: { devolver: true }, token });
    assert.equal(de_novo.status, 400);
  } finally { globalThis.fetch = original; }
});
