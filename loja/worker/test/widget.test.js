import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularWidget, janelas, inicioDoDiaBR, tokensIguais } from '../src/widget.js';

// 13/12/2026 14:00 em Brasília = 17:00 UTC
const AGORA = Date.parse('2026-12-13T17:00:00Z');

test('o dia começa à meia-noite de Brasília', () => {
  assert.equal(new Date(inicioDoDiaBR(AGORA)).toISOString(), '2026-12-13T03:00:00.000Z');
  assert.equal(new Date(inicioDoDiaBR(Date.parse('2026-12-14T02:30:00Z'))).toISOString(), '2026-12-13T03:00:00.000Z');
});

test('hoje compara com ontem até a mesma hora', () => {
  const j = janelas('hoje', AGORA);
  assert.equal(new Date(j.anterior[0]).toISOString(), '2026-12-12T03:00:00.000Z');
  assert.equal(new Date(j.anterior[1]).toISOString(), '2026-12-12T17:00:00.000Z');
});

test('receita, vendas, ticket médio, conversão e variação', () => {
  const vendas = [
    { criadoEm: '2026-12-13T12:00:00Z', total: 119.9, moeda: 'BRL' },
    { criadoEm: '2026-12-13T16:30:00Z', total: 149.9, moeda: 'BRL' },
    { criadoEm: '2026-12-13T16:40:00Z', total: 50, moeda: 'EUR' }, // fica fora
    { criadoEm: '2026-12-12T10:00:00Z', total: 100, moeda: 'BRL' }, // ontem antes das 14h
    { criadoEm: '2026-12-12T20:00:00Z', total: 999, moeda: 'BRL' }, // ontem depois das 14h: fora da comparação
  ];
  const w = calcularWidget({ vendas, visitas: { atual: 40, anterior: 20 }, agora: AGORA, cor: '#c9eb3f' });
  assert.equal(w.receita, 269.8);
  assert.equal(w.vendas, 2);
  assert.equal(w.ticketMedio, 134.9);
  assert.equal(w.conversao, 5);
  assert.equal(w.visitasVariacao, 100);
  assert.equal(w.receitaVariacao, 170);
  assert.equal(w.cor, '#c9eb3f');
  assert.equal(w.serie.length, 14);
  assert.equal(w.serie.at(-1), 269.8);
});

test('sem visitas nem vendas não divide por zero', () => {
  const w = calcularWidget({ vendas: [], visitas: { atual: 0, anterior: 0 }, agora: AGORA });
  assert.equal(w.conversao, 0);
  assert.equal(w.ticketMedio, 0);
  assert.equal(w.receitaVariacao, 0);
});

test('7 dias soma por dia', () => {
  const w = calcularWidget({ vendas: [{ criadoEm: '2026-12-08T12:00:00Z', total: 10 }], visitas: { atual: 1, anterior: 0 }, periodo: '7', agora: AGORA });
  assert.equal(w.periodo, '7');
  assert.equal(w.serie.length, 7);
  assert.equal(w.receita, 10);
});

test('token confere sem vazar tempo', () => {
  assert.ok(tokensIguais('abc', 'abc'));
  assert.ok(!tokensIguais('abc', 'abd'));
  assert.ok(!tokensIguais('', ''));
});
