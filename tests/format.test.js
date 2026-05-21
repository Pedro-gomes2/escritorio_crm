import { test } from 'node:test';
import assert from 'node:assert/strict';
import { money, data, telefone, whatsappLink } from '../lib/format.js';

test('money formata BRL', () => {
  assert.match(money(1234.5), /R\$\s?1\.234,50/);
  assert.match(money(0), /R\$\s?0,00/);
  assert.match(money(null), /R\$\s?0,00/);
});

test('data formata timestamptz', () => {
  const out = data('2026-05-21T14:30:00Z');
  assert.match(out, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
});

test('telefone formata (DD) NNNNN-NNNN', () => {
  assert.equal(telefone('11987654321'), '(11) 98765-4321');
  assert.equal(telefone('1133334444'), '(11) 3333-4444');
});

test('whatsappLink monta wa.me com 55', () => {
  const url = whatsappLink('11987654321', 'Olá João');
  assert.equal(url, 'https://wa.me/5511987654321?text=Ol%C3%A1%20Jo%C3%A3o');
});

test('whatsappLink preserva 55 já presente', () => {
  const url = whatsappLink('5511987654321', '');
  assert.equal(url, 'https://wa.me/5511987654321?text=');
});
