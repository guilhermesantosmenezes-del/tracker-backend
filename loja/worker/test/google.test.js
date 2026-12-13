// Entrar com Google: o servidor só aceita token assinado pelo Google, para a nossa loja e não vencido.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conferirTokenDoGoogle } from '../src/clientes.js';

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
async function token(dados, chave = par.privateKey) {
  const corpo = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64(dados)}`;
  const ass = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(corpo));
  return `${corpo}.${Buffer.from(ass).toString('base64url')}`;
}
const agora = Date.now();
const bom = { iss: 'https://accounts.google.com', aud: 'loja-id', exp: Math.floor(agora / 1000) + 600, email: 'Ana@Gmail.com', email_verified: true, name: 'Ana Souza' };

test('token válido do Google entra com o e-mail em minúsculas', async () => {
  const r = await conferirTokenDoGoogle(await token(bom), 'loja-id', agora, [jwk]);
  assert.deepEqual(r, { email: 'ana@gmail.com', nome: 'Ana Souza' });
});

test('recusa token de outro site, vencido, sem e-mail confirmado ou com assinatura falsa', async () => {
  await assert.rejects(conferirTokenDoGoogle(await token(bom), 'outro-id', agora, [jwk]));
  await assert.rejects(conferirTokenDoGoogle(await token({ ...bom, exp: 1 }), 'loja-id', agora, [jwk]));
  await assert.rejects(conferirTokenDoGoogle(await token({ ...bom, email_verified: false }), 'loja-id', agora, [jwk]));
  const outro = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  await assert.rejects(conferirTokenDoGoogle(await token(bom, outro.privateKey), 'loja-id', agora, [jwk]));
});
