import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash } from '../lib/router.js';

test('parseHash retorna dashboard como default', () => {
  assert.deepEqual(parseHash(''), { module: 'dashboard', params: {} });
  assert.deepEqual(parseHash('#'), { module: 'dashboard', params: {} });
});

test('parseHash extrai modulo sem params', () => {
  assert.deepEqual(parseHash('#crm'), { module: 'crm', params: {} });
});

test('parseHash extrai id', () => {
  assert.deepEqual(parseHash('#clientes/abc-123'), { module: 'clientes', params: { id: 'abc-123' } });
});

test('parseHash trata processos/:id', () => {
  assert.deepEqual(parseHash('#processos/xyz'), { module: 'processos-detalhe', params: { id: 'xyz' } });
});
