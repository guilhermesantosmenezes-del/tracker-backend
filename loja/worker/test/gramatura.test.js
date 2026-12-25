import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharVariante, temGramatura, textoComGramaturas, calcularCarrinho } from '../../site/js/frete-calc.js';

const opcoes = [{ nome: 'Cor', valores: ['Preto', 'Off-White', 'Marrom', 'Vermelha'] }, { nome: 'Tamanho', valores: ['M'] }, { nome: 'Modelo', valores: ['Básica', 'Oversized'] }];
const variantes = [
  { id: 'p-over', valores: ['Preto', 'M', 'Oversized'], preco: 149.9 },
  { id: 'v-over', valores: ['Vermelha', 'M', 'Oversized'], preco: 149.9 },
  { id: 'o-bas', valores: ['Off-White', 'M', 'Básica'], preco: 119.9 },
];
const ligado = { id: 'cam', nome: 'Camiseta', categoria: 'camiseta', gramaturas: true, opcoes, variantes };
const desligado = { ...ligado, gramaturas: undefined };

test('gramatura: só com a chave ligada, só na Oversized off white, marrom e preta', () => {
  assert.equal(temGramatura(ligado, ['Preto', 'M', 'Oversized']), true);
  assert.equal(temGramatura(ligado, ['Marrom', '', 'Oversized']), true);
  assert.equal(temGramatura(ligado, ['Vermelha', 'M', 'Oversized']), false);
  assert.equal(temGramatura(ligado, ['Off-White', 'M', 'Básica']), false);
  assert.equal(temGramatura(desligado, ['Preto', 'M', 'Oversized']), false);
});

test('gramatura: variante com ~170g leva a gramatura no nome e o mesmo preço', () => {
  const v = acharVariante(ligado, 'p-over~170g');
  assert.equal(v.id, 'p-over~170g');
  assert.equal(v.valores.at(-1), '170 g');
  const conta = calcularCarrinho({}, [{ produto: ligado, variante: v, qtd: 1 }]);
  assert.equal(conta.linhas[0].preco, 149.9);
  assert.match(conta.linhas[0].detalhe, /170 g/);
  assert.equal(acharVariante(ligado, 'v-over~170g'), undefined);
  assert.equal(acharVariante(desligado, 'p-over~240g'), undefined);
  assert.equal(acharVariante(ligado, 'p-over~200g'), undefined);
});

test('gramatura: textos passam a citar 170 g e 240 g', () => {
  assert.equal(textoComGramaturas(ligado, 'Malha 240 g'), 'Malha 170 g ou 240 g');
  assert.equal(textoComGramaturas(ligado, 'Gramatura: Oversized 240 g/m², Básica 180 g/m²'), 'Gramatura: Oversized 170 g ou 240 g/m², Básica 180 g/m²');
  assert.equal(textoComGramaturas(desligado, 'Malha 240 g'), 'Malha 240 g');
});
