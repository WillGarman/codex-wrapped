import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_PERSONAS, encodeCard, decodeCard } from '../src/links.ts';

const card = {
  year: 2024, prompts: 1200, agents: 42, tools: 3300, sessions: 300,
  activeDays: 200, streak: 27, tokens: 123456789, persona: 'Night Owl',
  color: 4, style: 3, format: 2, demo: false
};

test('share fragments round trip all allowed personas and optional tokens', () => {
  for (const persona of CARD_PERSONAS) {
    for (const tokens of [null, 0, Number.MAX_SAFE_INTEGER]) {
      const input = { ...card, persona, tokens, demo: true };
      const hash = encodeCard(input);
      assert.match(hash, /^#card=[A-Za-z0-9_-]+$/);
      assert.deepEqual(decodeCard(hash), input);
    }
  }
});

test('invalid values and untrusted fragments are rejected', () => {
  for (const change of [
    { year: 1899 }, { prompts: -1 }, { tools: 1.5 }, { tokens: Infinity },
    { activeDays: 367 }, { streak: 201 }, { persona: '<script>' },
    { color: 5 }, { style: -1 }, { format: 3 }, { demo: 1 }
  ]) assert.throws(() => encodeCard({ ...card, ...change }));
  const raw = data => '#card=' + btoa(JSON.stringify(data)).replace(/=+$/, '');
  for (const hash of ['', '#card=', '#card=%%%','https://example.com/#card=abc',
    '#card=' + 'A'.repeat(300), raw({}), raw([2, 2024]),
    raw([1, 2024, 1200, 42, 3300, 300, 200, 27, -1, 99, 4, 3, 2, 0]),
    raw([1, 2024, 1200, 42, 3300, 300, 200, 27, -2, 0, 4, 3, 2, 0]),
    raw([1, 2024, 1200, 42, 3300, 300, 200, 27, -1, 0, 4, 3, 2, 2]),
    raw([1, 2024, '1200', 42, 3300, 300, 200, 27, -1, 0, 4, 3, 2, 0])
  ]) assert.equal(decodeCard(hash), null);
  assert.equal(decodeCard(encodeCard(card) + '='), null);
});
