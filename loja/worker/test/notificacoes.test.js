// Notificações no celular (Web Push): o conteúdo sai cifrado do jeito que o aparelho consegue abrir,
// e a venda nova (aqui, pedido de teste) dispara a notificação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import servidor from '../src/index.js';
import catalogo from '../../site/produtos.json' with { type: 'json' };

function kvFalso() {
  const dados = new Map();
  return {
    async get(k, tipo) { const v = dados.get(k); return v && tipo === 'json' ? JSON.parse(v) : v ?? null; },
    async getWithMetadata(k) { return { value: dados.get(k) ?? null, metadata: null }; },
    async put(k, v) { dados.set(k, v); },
    async delete(k) { dados.delete(k); },
    async list({ prefix }) { return { keys: [...dados.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; },
  };
}

const b64url = (b) => Buffer.from(b).toString('base64url');
const env = { PEDIDOS: kvFalso(), ADMIN_SENHA: 'senha-forte-de-teste', SITE_URL: 'https://loja.teste' };
const chamar = (caminho, { metodo = 'GET', corpo, token } = {}) => servidor.fetch(new Request(`https://api.teste${caminho}`, {
  method: metodo,
  headers: { 'Content-Type': 'application/json', Origin: 'https://loja.teste', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: corpo === undefined ? undefined : JSON.stringify(corpo),
}), env);

// Abre a mensagem como o aparelho faria (RFC 8291), para conferir a cifragem do servidor.
async function decifrar(corpo, aparelho, segredo) {
  const sal = corpo.slice(0, 16);
  const idlen = corpo[20];
  const servidorPub = corpo.slice(21, 21 + idlen);
  const cifrado = corpo.slice(21 + idlen);
  const pubAparelho = new Uint8Array(await crypto.subtle.exportKey('raw', aparelho.publicKey));
  const chaveServidor = await crypto.subtle.importKey('raw', servidorPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: chaveServidor }, aparelho.privateKey, 256));
  const hkdf = async (s, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info },
    await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const info = new Uint8Array([...new TextEncoder().encode('WebPush: info\0'), ...pubAparelho, ...servidorPub]);
  const ikm = await hkdf(segredo, ecdh, info, 32);
  const cek = await hkdf(sal, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sal, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);
  const aberto = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce },
    await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cifrado));
  assert.equal(aberto.at(-1), 2);
  return JSON.parse(new TextDecoder().decode(aberto.slice(0, -1)));
}

test('ativar aparelho, notificação de teste e venda nova chegam cifradas e assinadas', async () => {
  const token = (await (await chamar('/api/painel/entrar', { metodo: 'POST', corpo: { senha: env.ADMIN_SENHA } })).json()).token;
  const info = await (await chamar('/api/painel/notificacoes', { token })).json();
  assert.equal(Buffer.from(info.chavePublica, 'base64url').length, 65);
  assert.deepEqual(info.ajustes, { vendas: true, carrinhos: true, visitas: 'desligado' });

  const aparelho = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const segredo = crypto.getRandomValues(new Uint8Array(16));
  const inscricao = { endpoint: 'https://push.exemplo.com/enviar/abc', keys: { p256dh: b64url(await crypto.subtle.exportKey('raw', aparelho.publicKey)), auth: b64url(segredo) } };
  assert.equal((await chamar('/api/painel/notificacoes', { metodo: 'POST', token, corpo: { inscricao, aparelho: 'iPhone' } })).status, 200);

  const recebidos = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, op = {}) => {
    if (String(url).startsWith('https://push.exemplo.com/')) { recebidos.push({ url, op }); return new Response('', { status: 201 }); }
    return fetchOriginal(url, op);
  };
  try {
    const r = await (await chamar('/api/painel/notificacoes/teste', { metodo: 'POST', token, corpo: {} })).json();
    assert.equal(r.enviados, 1);
    const [primeiro] = recebidos;
    assert.equal(primeiro.op.headers['Content-Encoding'], 'aes128gcm');
    const msg = await decifrar(new Uint8Array(primeiro.op.body), aparelho, segredo);
    assert.equal(msg.titulo, '🛒💣 Notificações ligadas');

    // assinatura VAPID confere com a chave pública que o app usa
    const [, jwt, k] = primeiro.op.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
    assert.equal(k, info.chavePublica);
    const [h, c, s] = jwt.split('.');
    const publica = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publica, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${c}`)));
    const claims = JSON.parse(Buffer.from(c, 'base64url'));
    assert.equal(claims.aud, 'https://push.exemplo.com');
    assert.equal(claims.sub, 'https://loja.teste');

    // pedido na loja de teste (sem chaves de pagamento) vira "Pedido de teste" no celular
    const p = catalogo.produtos.find((x) => x.variantes?.some((v) => v.disponivel) && !x.colecao);
    const v = p.variantes.find((x) => x.disponivel);
    const pedido = await (await chamar('/api/checkout', { metodo: 'POST', corpo: {
      itens: [{ id: p.id, variante: v.id, qtd: 1 }], pais: 'BR', freteId: 'pac',
      cliente: { nome: 'Maria Teste', email: 'maria@exemplo.com', telefone: '31999990000', documento: '12345678909', cep: '35430205', endereco: 'Rua A, 10', cidade: 'Ponte Nova', estado: 'MG' },
    } })).json();
    assert.ok(pedido.numero, JSON.stringify(pedido));
    {
      const ultimo = recebidos.at(-1);
      const venda = await decifrar(new Uint8Array(ultimo.op.body), aparelho, segredo);
      assert.match(venda.titulo, /^🛒💣 Pedido de teste: R\$/);
      assert.match(venda.texto, /Ponte Nova\/MG · Maria$/);
      assert.ok(venda.imagem, 'foto da peça');
      assert.match(venda.url, /#\/pedidos\//);
    }

    // aparelho que não existe mais sai da lista sozinho
    globalThis.fetch = async () => new Response('', { status: 410 });
    await chamar('/api/painel/notificacoes/teste', { metodo: 'POST', token, corpo: {} });
    const depois = await (await chamar('/api/painel/notificacoes', { token })).json();
    assert.equal(depois.aparelhos.length, 0);
  } finally { globalThis.fetch = fetchOriginal; }

  // carrinho parado há mais de 3 h: aviso 💭🛒 uma vez só
  const recebidos2 = [];
  const original2 = globalThis.fetch;
  await chamar('/api/painel/notificacoes', { metodo: 'POST', token, corpo: { inscricao, aparelho: 'iPhone' } });
  globalThis.fetch = async (url, op = {}) => { if (String(url).startsWith('https://push.exemplo.com/')) { recebidos2.push(op); return new Response('', { status: 201 }); } return original2(url, op); };
  try {
    const { lembrarCarrinhos } = await import('../src/carrinhos.js');
    const p = catalogo.produtos.find((x) => x.variantes?.some((v) => v.disponivel) && !x.colecao);
    const v = p.variantes.find((x) => x.disponivel);
    await chamar('/api/carrinho', { metodo: 'POST', corpo: { email: 'joana@exemplo.com', nome: 'Joana Silva', consentimento: true, itens: [{ id: p.id, variante: v.id, qtd: 2 }] } });
    await lembrarCarrinhos(env, Date.now() + 4 * 3600000);
    await lembrarCarrinhos(env, Date.now() + 5 * 3600000);
    assert.equal(recebidos2.length, 1);
    const aviso = await decifrar(new Uint8Array(recebidos2[0].body), aparelho, segredo);
    assert.match(aviso.titulo, /^💭🛒 Carrinho parado: R\$/);
    assert.match(aviso.texto, /· Joana$/);
  } finally { globalThis.fetch = original2; }

  const aj = await (await chamar('/api/painel/notificacoes/ajustes', { metodo: 'PUT', token, corpo: { visitas: 'hora', vendas: false } })).json();
  assert.deepEqual(aj.ajustes, { vendas: false, carrinhos: true, visitas: 'hora' });
  assert.equal((await chamar('/api/painel/notificacoes', { metodo: 'GET' })).status, 401);
});
