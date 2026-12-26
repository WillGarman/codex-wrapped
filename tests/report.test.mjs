import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, derive, demo, compact } from '../src/report.ts';

function fixture() {
  const hours = Array(24).fill(0);
  hours[12] = 6;
  return {
    version: 1, year: 1970, sessions: 2, prompts: 6, projects: 1,
    tools: 2, agents: 0, tokens: null,
    days: { '1970-01-01': 2, '1970-01-02': 3, '1970-01-04': 1 },
    hours, models: { 'gpt-5.4': 4, 'private-model-name': 2 }
  };
}

test('normalization returns only aggregate data and safe model labels', () => {
  const input = fixture();
  const result = normalize(input);
  assert.deepEqual(result.models, { 'gpt-5.4': 4, Other: 2 });
  assert.equal(input.models['private-model-name'], 2);
  assert.notEqual(result.hours, input.hours);
  assert.throws(() => normalize({ ...input, email: 'person@example.com' }));
  assert.throws(() => normalize(JSON.parse('{"__proto__":{"polluted":true}}')));
  assert.throws(() => normalize({ ...input, models: JSON.parse('{"constructor":6}') }));
});

test('malformed, inconsistent and empty reports are rejected', () => {
  const input = fixture();
  for (const change of [
    { version: 2 }, { year: 1800 }, { prompts: 0 }, { sessions: 0 },
    { tokens: -1 }, { tools: Infinity }, { agents: 0.5 },
    { hours: [6] }, { hours: Array(24).fill(0) },
    { days: { '1970-02-30': 6 } }, { days: { '1971-01-01': 6 } },
    { models: { 'gpt-5.4': 5 } }, { days: [] }
  ]) assert.throws(() => normalize({ ...input, ...change }));
  assert.throws(() => normalize(null));
});

test('derived statistics use calendar days and stable peak tie handling', () => {
  const d = derive(normalize(fixture()));
  assert.equal(d.streak, 2);
  assert.equal(d.activeDays, 3);
  assert.equal(d.peakDay, '1970-01-02');
  assert.equal(d.peakHour, 12);
  assert.equal(d.peakMonth, 0);
  assert.deepEqual(d.months, [6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(d.topModel, 'gpt-5.4');
});

test('personas reflect different measured behaviors', () => {
  const base = normalize(fixture());
  const night = Array(24).fill(0); night[23] = 6;
  const morning = Array(24).fill(0); morning[7] = 6;
  assert.equal(derive({ ...base, hours: night }).persona, 'Night Owl');
  assert.equal(derive({ ...base, hours: morning }).persona, 'Early Bird');
  assert.equal(derive({ ...base, agents: 2 }).persona, 'The Architect');
  assert.equal(derive({ ...base, tools: 12 }).persona, 'Toolsmith');
  assert.equal(derive(base).persona, 'Sprint Pilot');
  const days = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [
    new Date(Date.UTC(1970, 0, i + 1)).toISOString().slice(0, 10), 1
  ]));
  assert.equal(derive({ ...base, days }).persona, 'Steady Builder');
});

test('demo is repeatable, realistic and valid', () => {
  const a = demo(2025);
  assert.deepEqual(a, demo(2025));
  assert.deepEqual(normalize(a), a);
  assert.ok(a.prompts > 3000 && a.prompts < 5500);
  assert.ok(Object.keys(a.days).length > 240);
  assert.ok(a.tokens > 100_000_000 && a.tokens < 400_000_000);
  assert.equal(derive(a).topModel, 'gpt-5.4');
  assert.equal(derive(a).persona, 'Night Owl');
  const current = demo(new Date().getFullYear());
  assert.deepEqual(normalize(current), current);
});

test('compact formats counts and rolls over rounded boundaries', () => {
  for (const [n, expected] of [[0, '0'], [999, '999'], [1234, '1.2K'], [1_250_000, '1.3M'], [999_950, '1M']]) {
    assert.equal(compact(n), expected);
  }
});

test('agent summaries are numeric only and partition the exact total', () => {
  const report = demo(2025);
  for (const change of [
    { mainTokens: 1 }, { subagentTokens: null }, { otherTokens: -1 },
    { maxInSession: report.swarm.spawned + 1 }, { peakParallel: 0 },
    { spawned: '12' }, { thread_id: 'SYNTHETIC_PRIVATE_MARKER' },
  ]) assert.throws(() => normalize({ ...report, swarm: { ...report.swarm, ...change } }));
  const old = normalize(fixture());
  assert.equal(old.swarm, undefined);
});

test('monthly tokens are optional and match the full year exactly',()=>{
  const old=normalize(fixture());
  assert.equal(old.monthlyTokens,undefined);
  const report=demo(2025);
  assert.equal(report.monthlyTokens.length,12);
  assert.equal(report.monthlyTokens.reduce((sum,n)=>sum+n),report.tokens);
  for (const monthlyTokens of [null,[],Array(12).fill(0),Array(12).fill(-1),Array(12).fill('secret'),{source:'private'}]) {
    assert.throws(()=>normalize({...report,monthlyTokens}));
  }
  assert.throws(()=>normalize({...old,monthlyTokens:Array(12).fill(0)}));
});

test('top prompts accept only recorded days, public models and bounded ranked totals',()=>{
  const report=demo(2025);
  assert.equal(report.topPrompts.length,3);
  const [a,b,c]=report.topPrompts;
  assert.deepEqual(normalize(report),report);
  for (const topPrompts of [
    [b,a], [a,b,c,c], [], [{...a,text:'private'}], [{...a,day:'2024-02-31'}],
    [{...a,model:'custom'}], [{...a,tokens:0}], [{...a,tokens:report.tokens+1}]
  ]) assert.throws(()=>normalize({...report,topPrompts}));
  const {topPrompts,...old}=report;
  assert.equal(normalize(old).topPrompts,undefined);
});

test('runtime is optional and only accepts numeric aggregate durations', () => {
  const old = fixture();
  assert.equal(normalize(old).runtime, undefined);
  const single = { mainMs: 4200, subagentMs: null };
  assert.deepEqual(normalize({ ...old, runtime: single }).runtime, single);
  for (const runtime of [null, {}, {mainMs: 1}, { ...single, mainMs: NaN },
    { ...single, subagentMs: -1 }, { ...single, mainMs: "10" }, { ...single, mainMs: null },
    { ...single, private: 'SYNTHETIC_PRIVATE_MARKER' },
    { mainMs: Number.MAX_SAFE_INTEGER, subagentMs: 1 }
  ]) assert.throws(() => normalize({ ...old, runtime }));
});
