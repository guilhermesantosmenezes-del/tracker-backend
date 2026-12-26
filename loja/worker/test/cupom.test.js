// Cupom no cálculo do carrinho: só em real, fora da Europe Collection, não soma com o desconto por quantidade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularCarrinho } from '../../site/js/frete-calc.js';
import catalogo from '../../site/produtos.json' with { type: 'json' };

const { regras, produtos } = catalogo;
const camiseta = produtos.find((p) => p.categoria === 'camiseta' && !p.colecao);
const europa = produtos.find((p) => p.colecao);
const item = (produto, qtd) => ({ produto, variante: produto.variantes[0], qtd });

test('cupom de 10% vale em uma camiseta', () => {
  const c = calcularCarrinho(regras, [item(camiseta, 1)], { cupomPercentual: 10 });
  assert.equal(c.descontoCupom, Math.round(c.subtotal * 10) / 100);
  assert.equal(c.percentualCupom, 10);
  assert.equal(c.totalProdutos, Math.round((c.subtotal - c.descontoCupom) * 100) / 100);
});

test('com 3 camisetas vale o desconto por quantidade (11%), não o cupom', () => {
  const c = calcularCarrinho(regras, [item(camiseta, 3)], { cupomPercentual: 10 });
  assert.equal(c.descontoCupom, 0);
  assert.equal(c.cupomIgnorado, true);
  assert.ok(c.descontoQuantidade > 0);
});

test('cupom não vale em euro', () => {
  const c = calcularCarrinho(regras, [item(europa, 1)], { moeda: 'EUR', cupomPercentual: 10 });
  assert.equal(c.descontoCupom, 0);
  assert.equal(c.totalProdutos, c.subtotal);
});

test('cupom está nas regras do catálogo', () => {
  assert.deepEqual(regras.cupons.map((x) => x.codigo), ['BEMVINDO10']);
});

const moletom = produtos.find((p) => p.categoria === 'moletom' && !p.colecao);
const acessorio = produtos.find((p) => p.categoria === 'acessorio' && !p.colecao && !p.brinde);

test('cupom "cada peça sai a" só nas categorias ligadas', () => {
  const cupom = { tipoDesconto: 'preco_peca', precoPeca: 50, categorias: ['camiseta'] };
  const c = calcularCarrinho(regras, [item(camiseta, 2), item(moletom, 1)], { cupom });
  const precoCamiseta = camiseta.variantes[0].preco;
  assert.equal(c.descontoCupom, Math.round(2 * (precoCamiseta - 50) * 100) / 100);
  assert.equal(c.tipoCupom, 'preco_peca');
  assert.equal(c.precoPecaCupom, 50);
});

test('cupom em % só nas categorias ligadas', () => {
  const cupom = { percentual: 10, categorias: ['moletom'] };
  const c = calcularCarrinho(regras, [item(camiseta, 1), item(moletom, 1)], { cupom });
  assert.equal(c.descontoCupom, Math.round(moletom.variantes[0].preco * 10) / 100);
});

test('cupom sem peça aceita no carrinho avisa e não desconta', () => {
  const c = calcularCarrinho(regras, [item(acessorio, 1)], { cupom: { percentual: 10, categorias: ['camiseta'] } });
  assert.equal(c.descontoCupom, 0);
  assert.equal(c.cupomSemPecas, true);
  assert.equal(c.cupomIgnorado, false);
});

test('peça que já custa menos que o preço do cupom não muda', () => {
  const c = calcularCarrinho(regras, [item(camiseta, 1)], { cupom: { tipoDesconto: 'preco_peca', precoPeca: 9999 } });
  assert.equal(c.descontoCupom, 0);
  assert.equal(c.cupomIgnorado, false);
});
