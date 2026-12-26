import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_PERSONAS, encodeCard, decodeCard } from '../src/links.ts';

const card = {
  year: 2024, prompts: 1200, agents: 42, tools: 3300, sessions: 300,
  activeDays: 200, streak: 27, tokens: 123456789, persona: 'Night Owl',
  color: 4, style: 3, format: 2, demo: false
};

test('share paths round trip all allowed personas and optional tokens', () => {
  for (const persona of CARD_PERSONAS) {
    for (const tokens of [null, 0, Number.MAX_SAFE_INTEGER]) {
      const input = { ...card, persona, tokens, demo: true };
      const path = encodeCard(input);
      assert.match(path, /^\/share\/[A-Za-z0-9_-]+$/);
      assert.deepEqual(decodeCard('#card=' + path.slice(7)), input);
      assert.deepEqual(decodeCard(path), input);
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
  for (const invalid of ['/share/', '/share/xxx', '/share/' + 'a'.repeat(251), encodeCard(card) + '=', encodeCard(card) + '/other']) {
    assert.equal(decodeCard(invalid), null)
  }
});

test('new summaries omit persona data and older cards still decode', () => {
  const {persona, ...current}=card
  const data=encodeCard(current)
  const payload=JSON.parse(Buffer.from(data.slice(7),'base64url').toString('utf8'))
  assert.deepEqual(payload,[2,2024,1200,42,3300,300,200,27,123456789,4,3,2,0])
  assert.deepEqual(decodeCard(data),current)
  const old=[1,2024,1200,42,3300,300,200,27,123456789,0,4,3,2,0]
  assert.deepEqual(decodeCard('#card='+Buffer.from(JSON.stringify(old)).toString('base64url')),card)
  for(const malformed of [[1,...payload.slice(1)],[2,...old.slice(1)],[3,...payload.slice(1)]]) {
    assert.equal(decodeCard('#card='+Buffer.from(JSON.stringify(malformed)).toString('base64url')),null)
  }
})

test('the Agents layout shares only the displayed aggregates, with no hidden recap fields', () => {
  const swarm = { spawned: 18, maxInSession: 7, peakParallel: null, mainTokens: 450, subagentTokens: 555, otherTokens: null };
  const input = { ...card, swarm, style: 4 };
  const path = encodeCard(input);
  const payload = JSON.parse(Buffer.from(path.slice(7), 'base64url').toString('utf8'));
  assert.deepEqual(payload, [3, 2024, 18, 7, -1, 450, 555, -1, 4, 2, 0]);
  assert.deepEqual(decodeCard(path), { year: 2024, swarm, style: 4, color: 4, format: 2, demo: false });
  assert.equal(encodeCard({ ...card, swarm }), encodeCard(card));
  for (const [i,n] of [[2,-1],[3,19],[4,-2],[5,Number.MAX_SAFE_INTEGER],[8,7],[9,3],[10,2]]) {
    const invalid = [...payload];
    invalid[i] = n;
    assert.equal(decodeCard('#card='+Buffer.from(JSON.stringify(invalid)).toString('base64url')), null);
  }
});
