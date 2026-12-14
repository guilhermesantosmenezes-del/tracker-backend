import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularCarrinho } from '../../site/js/frete-calc.js';

const regras = { desconto_quantidade: [{ minimo: 3, percentual: 11 }], desconto_quantidade_categorias: ['camiseta'] };
const camiseta = { id: 'cam', nome: 'Camiseta', categoria: 'camiseta' };
const caneca = { id: 'caneca', nome: 'Caneca', categoria: 'acessorio', brinde: { com1: 5, com2: 0 } };
const chaveiro = { id: 'chav', nome: 'Chaveiro', categoria: 'acessorio', brinde: { com_1: 5, com_2: 0 } };
const v = (preco) => ({ id: 'v' + preco, valores: [], preco });
const item = (produto, qtd, preco) => ({ produto, variante: v(preco), qtd });

test('brinde: preço normal sem camiseta', () => {
  const c = calcularCarrinho(regras, [item(caneca, 1, 15)]);
  assert.equal(c.descontoBrinde, 0);
  assert.equal(c.totalProdutos, 15);
});

test('brinde: R$5 com 1 camiseta, só 1 unidade de 1 produto (o de maior desconto)', () => {
  const c = calcularCarrinho(regras, [item(camiseta, 1, 119.9), item(caneca, 2, 15), item(chaveiro, 1, 10)]);
  assert.equal(c.descontoBrinde, 10); // só a caneca 15→5; chaveiro paga cheio
  assert.equal(c.totalProdutos, 119.9 + 5 + 15 + 10);
});

test('brinde: grátis com 2 ou mais camisetas, não muda com 3', () => {
  const c2 = calcularCarrinho(regras, [item(camiseta, 2, 119.9), item(caneca, 1, 15), item(chaveiro, 1, 10)]);
  assert.equal(c2.descontoBrinde, 15);
  const c3 = calcularCarrinho(regras, [item(camiseta, 3, 119.9), item(caneca, 1, 15)]);
  assert.equal(c3.descontoBrinde, 15);
});


test('brinde por variação: preço próprio e variação fora do brinde', () => {
  const copo = { id: 'copo', nome: 'Copo', categoria: 'acessorio', brinde: { com1: 5, com2: 0 } };
  const grande = { id: 'g', valores: ['450mL'], preco: 60, brinde: { com1: 20, com2: 10 } };
  const fora = { id: 'f', valores: ['190mL'], preco: 45, brinde: false };
  const c = calcularCarrinho(regras, [item(camiseta, 2, 119.9), { produto: copo, variante: grande, qtd: 1 }]);
  assert.equal(c.descontoBrinde, 50);
  const c2 = calcularCarrinho(regras, [item(camiseta, 2, 119.9), { produto: copo, variante: fora, qtd: 1 }]);
  assert.equal(c2.descontoBrinde, 0);
});

test('brinde: "Não quero nenhum" deixa tudo no preço cheio; escolha manda no item', () => {
  const itens = [item(camiseta, 1, 119.9), item(caneca, 1, 15), item(chaveiro, 1, 10)];
  const nenhum = calcularCarrinho(regras, itens, { brinde: 'nenhum' });
  assert.equal(nenhum.descontoBrinde, 0);
  assert.ok(nenhum.linhas.every((l) => l.precoBrinde == null));
  const chav = calcularCarrinho(regras, itens, { brinde: 'chav|v10' });
  assert.equal(chav.descontoBrinde, 5); // o chaveiro escolhido, mesmo a caneca dando mais
  assert.equal(chav.linhas.find((l) => l.id === 'chav').precoBrinde, 5);
  const inexistente = calcularCarrinho(regras, itens, { brinde: 'xx|yy' });
  assert.equal(inexistente.descontoBrinde, 10); // escolha que não está no carrinho: volta ao automático
});
