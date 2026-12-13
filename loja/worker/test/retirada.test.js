import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarEmail } from '../src/emails.js';

const pedido = { numero: 'PN1', cliente: { nome: 'Ana Silva' }, itens: [{ qtd: 1, nome: 'Chaveiro' }], frete: { id: 'retirada', nome: 'Retirar em Ponte Nova', preco: 0 }, moeda: 'BRL' };

test('retirada: e-mail de "enviado" diz pronto para retirar, sem rastreio', () => {
  const e = montarEmail(pedido, 'enviado', 'https://loja');
  assert.match(e.assunto, /pronto para retirar/);
  assert.match(e.texto, /WhatsApp/);
  assert.doesNotMatch(e.texto, /rastreio/i);
});

test('entrega normal continua com o e-mail de envio', () => {
  const e = montarEmail({ ...pedido, frete: { id: 'me-1' }, rastreio: 'AB123BR' }, 'enviado', 'https://loja');
  assert.match(e.assunto, /foi enviado/);
});
