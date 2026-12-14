import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotaInstagram, resumirPosts } from '../src/instagram.js';

function kv() { const m = new Map(); return { m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; }
const resposta = { data: [
  { id: '1', media_type: 'IMAGE', media_url: 'https://cdn/a.jpg', permalink: 'https://instagram.com/p/a', caption: 'Drop novo\nlinha 2', timestamp: '2026-12-01' },
  { id: '2', media_type: 'VIDEO', thumbnail_url: 'https://cdn/b.jpg', media_url: 'https://cdn/b.mp4', permalink: 'https://instagram.com/p/b' },
  { id: '3', media_type: 'VIDEO', permalink: 'https://instagram.com/p/c' },
] };

test('resume posts: vídeo usa a capa, post sem imagem fica fora, legenda só a 1ª linha', () => {
  const posts = resumirPosts(resposta);
  assert.equal(posts.length, 2);
  assert.equal(posts[0].legenda, 'Drop novo');
  assert.equal(posts[1].imagem, 'https://cdn/b.jpg');
  assert.equal(posts[1].video, true);
});

test('sem token devolve lista vazia com aviso', async () => {
  const r = await rotaInstagram({});
  assert.deepEqual(r.posts, []);
  assert.match(r.aviso, /INSTAGRAM_TOKEN/);
});

test('guarda no KV por 1 hora e não chama o Instagram de novo', async () => {
  const env = { INSTAGRAM_TOKEN: 'x', PEDIDOS: kv() };
  let chamadas = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => { chamadas++; if (String(url).includes('refresh_access_token')) return new Response(JSON.stringify({ access_token: 'y' })); return new Response(JSON.stringify(resposta)); };
  try {
    const a = await rotaInstagram(env, 1e12);
    const b = await rotaInstagram(env, 1e12 + 60e3);
    assert.equal(a.posts.length, 2);
    assert.deepEqual(a, b);
    assert.equal(chamadas, 2); // renovação do token + 1 busca de posts
    assert.equal(JSON.parse(env.PEDIDOS.m.get('instagram:token')).token, 'y');
  } finally { globalThis.fetch = original; }
});
