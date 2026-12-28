import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createCollector, MAX_ROLLOUT_LINE_BYTES } from "../src/aggregate.mjs";
import { normalizeModelName } from "../src/models.mjs";

const year = 2026;
const morning = new Date(year, 3, 7, 9, 0).toISOString();
const afternoon = new Date(year, 3, 7, 15, 0).toISOString();
const previousYear = new Date(year - 1, 11, 31, 23, 59).toISOString();
const thisYear = new Date(year, 0, 1, 0, 1).toISOString();
const privateText = "SYNTHETIC_PRIVATE_SENTINEL";
const program = fileURLToPath(new URL("../public/wrap.mjs", import.meta.url));

function entry(type, payload, timestamp = morning) {
  return { timestamp, type, payload };
}

function event(type, payload = {}, time) {
  return entry("event_msg", { type, ...payload }, time);
}

function meta(id, payload, time) {
  return entry("session_meta", { id, ...payload }, time);
}

function snapshot(total, last, time) {
  return event("token_count", {
    info: {
      total_token_usage: { total_tokens: total },
      last_token_usage: { total_tokens: last },
    },
  }, time);
}

function read(collector, records) {
  const file = collector.startFile();
  for (const record of records) {
    const jsonl = typeof record === "string" ? record : JSON.stringify(record);
    file.line(jsonl);
  }
  file.finish();
  file.finish();
}

test("deduplicates archive copies, user events, tools, and mirrored token totals", () => {
  const collector = createCollector(year);
  const common = [
    meta(privateText, {
      cwd: `/private/${privateText}`,
      git: { repository_url: `https://example.invalid/${privateText}` },
    }),
    event("task_started", { turn_id: "one" }),
    event("user_message", { message_id: "prompt", message: privateText }),
    event("user_message", { message_id: "prompt", message: privateText }),
    event("item_completed", { turn_id: "one", item: { type: "UserMessage", id: "prompt" } }),
    entry("response_item", { type: "message", role: "user", content: [{ text: privateText }] }),
    entry("turn_context", { turn_id: "one", cwd: `/private/${privateText}`, model: "gpt-6.2-sol" }),
    entry("response_item", { type: "function_call", call_id: "tool", name: "spawn_agent", arguments: privateText }),
    event("collab_agent_spawn_begin", { call_id: "tool", prompt: privateText }),
    event("collab_agent_spawn_end", { call_id: "tool", new_thread_id: privateText }),
    event("item_completed", { item: { id: "tool", type: "CollabAgentToolCall", tool: "spawn_agent" } }),
    event("item_completed", { item: { id: "exec", type: "CommandExecution", command: [privateText] } }),
    entry("response_item", { type: "function_call_output", call_id: "tool", output: privateText }),
    snapshot(30, 30),
    snapshot(30, 30),
    entry("token_usage_record", {
      response_id: "response",
      usage: { input_tokens: 20, cached_input_tokens: 19, output_tokens: 10 },
    }),
    entry("token_usage_record", { response_id: "response", usage: { total_tokens: 30 } }),
  ];
  const complete = [
    ...common,
    event("task_started", { turn_id: "two" }, afternoon),
    entry("turn_context", { turn_id: "two", model: `gpt-6.2-sol-${privateText}` }, afternoon),
    event("user_message", { message: privateText }, afternoon),
    event("user_message", { message: privateText }, afternoon),
    `{"truncated":"${privateText}`,
  ];
  read(collector, common);
  read(collector, complete);
  read(collector, common);
  const report = collector.result();
  const hours = Array(24).fill(0);
  hours[9] = 1;
  hours[15] = 2;
  assert.deepEqual(report, {
    version: 1, year, sessions: 1, prompts: 3, projects: 1, tools: 2, agents: 1, tokens: 30,
    monthlyTokens: [0,0,0,30,0,0,0,0,0,0,0,0],
    topPrompts: [{day:"2026-04-07",model:"gpt-6.2-sol",tokens:30}],
    days: { "2026-04-07": 3 }, hours, models: { Other: 2, "gpt-6.2-sol": 1 },
  });
  assert.ok(!JSON.stringify(report).includes(privateText));
  assert.equal(normalizeModelName("__proto__"), "Other");
  assert.equal(normalizeModelName("gpt-5.3-codex-spark"), "gpt-5.3-codex-spark");
});

test("uses local year boundaries and counts only deltas in resumed rollouts", () => {
  const collector = createCollector(year);
  read(collector, [
    meta("resumed", { cwd: "C:\\private\\project" }, previousYear),
    event("user_message", {}, previousYear),
    snapshot(1000, 1000, previousYear),
    event("exec_command_begin", { call_id: "over-midnight" }, previousYear),
    event("exec_command_end", { call_id: "over-midnight" }, thisYear),
    event("user_message", {}, thisYear),
    snapshot(1030, 30, thisYear),
    snapshot(1030, 30, thisYear),
    snapshot(1060, 30, thisYear),
  ]);
  read(collector, [
    meta("another", { cwd: "c:/PRIVATE/project/" }, thisYear),
    event("item_completed", { item: { type: "UserMessage", id: "user" } }, thisYear),
    entry("response_item", { type: "message", role: "user" }, thisYear),
  ]);
  const report = collector.result();
  assert.equal(report.sessions, 2);
  assert.equal(report.projects, 1);
  assert.equal(report.tools, 0);
  assert.equal(report.tokens, 60);
  assert.equal(report.prompts, 2);
  assert.deepEqual(report.days, { "2026-01-01": 2 });
  assert.equal(report.hours[0], 2);
});

test("counts agent tools and tokens while keeping agent messages out of user activity", () => {
  const collector = createCollector(year);
  read(collector, [
    meta("agent", { source: { subagent: { thread_spawn: {} } }, cwd: "/agent/private" }),
    event("user_message", { message: privateText }),
    event("item_completed", { item: { id: "call", type: "CollabAgentToolCall", tool: "spawn_agent" } }),
    entry("token_usage_record", { thread_id: "other", response_id: "fork", usage: { total_tokens: 100 } }),
    entry("token_usage_record", { thread_id: "agent", response_id: "own", usage: { total_tokens: 0 } }),
  ]);
  const report = collector.result();
  assert.equal(report.sessions, 0);
  assert.equal(report.prompts, 0);
  assert.equal(report.projects, 0);
  assert.equal(report.tools, 1);
  assert.equal(report.agents, 1);
  assert.equal(report.tokens, 0);
  assert.equal(createCollector(year).result().tokens, null);
});

test("falls back to legacy response prompts without counting injected context", () => {
  const collector = createCollector(year);
  read(collector, [
    meta("legacy"),
    entry("response_item", {
      type: "message", role: "user", content: [{ type: "input_text", text: "<environment_context>" }],
    }),
    entry("response_item", { type: "message", role: "user", content: [{ type: "input_image" }] }),
    entry("turn_context", { model: "gpt-5.4-mini" }),
    event("token_count", { info: { total_token_usage: { total_tokens: -2 } } }),
    event("user_message", {}, "malformed"),
  ]);
  const report = collector.result();
  assert.equal(report.prompts, 1);
  assert.equal(report.tokens, null);
  assert.deepEqual(report.models, { "gpt-5.4-mini": 1 });
});

test("handles mixed rollout formats, internal work, and confirmed agent launches", () => {
  const collector = createCollector(year);
  read(collector, [
    meta("mixed"),
    event("task_started", { turn_id: "old" }),
    event("user_message", { message: privateText }),
    event("item_completed", { turn_id: "old", item: { type: "UserMessage", id: "first" } }),
    snapshot(100, 100),
    snapshot(150, 50),
    entry("token_usage_record", { response_id: "mirror", turn_id: "old", usage: { total_tokens: 50 } }),
    entry("token_usage_record", { response_id: "compaction", turn_id: "old", usage: { total_tokens: 25 } }),
    event("task_complete", { turn_id: "old" }),
    event("task_started", { turn_id: "new" }, afternoon),
    event("item_completed", { turn_id: "new", item: { type: "UserMessage", id: "second" } }, afternoon),
    entry("response_item", { type: "function_call", name: "spawn_agent", call_id: "failed" }),
    event("item_completed", {
      item: { id: "failed", type: "CollabAgentToolCall", tool: "spawn_agent", status: "failed" },
    }),
    event("item_completed", {
      item: { id: "started", type: "SubAgentActivity", kind: "started", agent_thread_id: "child" },
    }),
  ]);
  read(collector, [
    meta("internal", { source: { internal: "memory_consolidation" }, thread_source: "memory_consolidation" }),
    event("user_message", { message: privateText }),
  ]);
  const report = collector.result();
  assert.equal(report.sessions, 1);
  assert.equal(report.prompts, 2);
  assert.equal(report.tools, 2);
  assert.equal(report.agents, 1);
  assert.equal(report.tokens, 175);
});

test("omits the copied ancestor prefix after a fork and preserves the token baseline", () => {
  const collector = createCollector(year);
  const parent = [
    event("user_message", { message: privateText }),
    entry("response_item", { type: "function_call", call_id: "once", name: "shell" }),
    snapshot(100, 100),
  ];
  read(collector, [meta("parent"), ...parent]);
  read(collector, [
    meta("child", {}, afternoon),
    meta("parent", { timestamp: morning }, afternoon),
    ...parent.map((row) => ({ ...row, timestamp: afternoon })),
    event("thread_settings_applied", { thread_id: "child" }, afternoon),
    event("user_message", {}, afternoon),
    snapshot(150, 50, afternoon),
  ]);
  const report = collector.result();
  assert.equal(report.sessions, 2);
  assert.equal(report.prompts, 2);
  assert.equal(report.tools, 1);
  assert.equal(report.tokens, 150);
});

async function sandbox(t) {
  const path = await mkdtemp(join(tmpdir(), "codex-wrapped-test-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

function run(home, ...args) {
  return spawnSync(process.execPath, [program, ...args], {
    cwd: home,
    env: { ...process.env, CODEX_HOME: home, TZ: "America/Los_Angeles" },
    encoding: "utf8",
  });
}

test("the standalone CLI scans nested and archived logs and emits only the aggregate", async (t) => {
  const home = await sandbox(t);
  const sessions = join(home, "sessions", "2026", "01", "01");
  const archive = join(home, "archived_sessions");
  await mkdir(sessions, { recursive: true });
  await mkdir(archive);
  const timestamp = "2027-01-01T07:45:00.000Z";
  const lines = [
    meta(privateText, { cwd: `/work/${privateText}` }, timestamp),
    event("user_message", { message: privateText }, timestamp),
  ].map(JSON.stringify).join("\r\n");
  await writeFile(join(sessions, "test.jsonl"), `\uFEFF${lines}\r\n${"x".repeat(MAX_ROLLOUT_LINE_BYTES + 1)}\r\n{`);
  await writeFile(join(archive, "test-copy.jsonl"), lines);
  await writeFile(join(archive, "invalid.jsonl.zst"), "synthetic");
  await writeFile(join(home, "auth.json"), privateText);
  if (process.platform !== "win32") {
    const external = await sandbox(t);
    await writeFile(join(external, "outside.jsonl"), JSON.stringify(meta("elsewhere", {}, timestamp)));
    await symlink(external, join(sessions, "linked"));
    await symlink(join(external, "outside.jsonl"), join(sessions, "linked.jsonl"));
  }
  const command = run(home, "--year", "2026", "--out", "codex-wrapped-2026.json");
  assert.equal(command.status, 0, command.stderr);
  assert.equal(command.stdout, "");
  assert.match(command.stderr, /2 malformed or oversized lines/);
  assert.match(command.stderr, /1 unreadable location/);
  const reportPath = join(home, "codex-wrapped-2026.json");
  const reportText = await readFile(reportPath, "utf8");
  const report = JSON.parse(reportText);
  assert.equal(report.sessions, 1);
  assert.equal(report.prompts, 1);
  assert.deepEqual(report.days, { "2026-12-31": 1 });
  assert.equal(report.hours[23], 1);
  for (const text of [reportText, command.stdout, command.stderr]) {
    assert.ok(!text.includes(privateText));
    assert.ok(!text.includes(home));
  }
  if (process.platform !== "win32") assert.equal((await stat(reportPath)).mode & 0o077, 0);
  const overwrite = run(home, "--year", "2026", "--out", "codex-wrapped-2026.json");
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /already exists/);
  assert.equal(await readFile(reportPath, "utf8"), reportText);

  const standalone = run(home, "--year", "2026", "--out", "recap.html");
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.match(standalone.stderr, /Your 2026 Wrapped is ready/);
  assert.match(standalone.stderr, /Some records couldn’t be read/);
  assert.doesNotMatch(standalone.stderr, /\d+ (sessions?|prompts?|malformed|unreadable)/);
  const html = await readFile(join(home, "recap.html"), "utf8");
  const embedded = html.match(/<script id="report" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(embedded);
  assert.deepEqual(JSON.parse(embedded[1]), report);
  assert.ok(!html.includes(privateText) && !html.includes(home));
  assert.ok(!html.includes("__WRAPPED_DATA__"));
  assert.equal(run(home, "--year", "2026", "--out", "recap.html").status, 1);

  const inside = run(home, "--year", "2026", "--out", join("sessions", "report.json"));
  assert.equal(inside.status, 1);
  assert.match(inside.stderr, /outside the Codex session directories/);
});

test("the CLI reads Zstandard-compressed rollouts", async (t) => {
  const home = await sandbox(t);
  const archive = join(home, "archived_sessions");
  await mkdir(archive);
  // A synthetic session_meta, user_message, and 100-token snapshot compressed with Node 22's zlib.
  const compressed = "KLUv/WCZAAUGAPLLJyNAi5sD+EbWhKnRUhiQCrP6Dw9tNOvC44eUiR9Cze+MYcuaFzHGmKnQc8QgrWFDhuc8vV8EGfb2Afv69HU05nUMWo4c7Fi/bdhDjDdQi7IW1WBqDSQoCAeMQFmqYC0KjcQDgpFEhHl6s8wLPQ4y1zfOJ/qmQYikPU9vvY496DAvX7+PpJ++kJkAmZqpDMViJCIgEQKLXFz/uNa8zulPAgoAOBJGT9yfKVAoCAnxUtt6dTJ3GUyWLGGCeGbNKA==";
  await writeFile(join(archive, "compressed.jsonl.zst"), Buffer.from(compressed, "base64"));
  const command = run(home, "--year", "2026");
  assert.equal(command.status, 0, command.stderr);
  assert.ok(!command.stdout.includes(privateText));
  const report = JSON.parse(command.stdout);
  assert.equal(report.sessions, 1);
  assert.equal(report.prompts, 1);
  assert.equal(report.tokens, 100);
});

test("the CLI handles help, invalid options, and missing session directories", async (t) => {
  const home = await sandbox(t);
  const help = run(home, "--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage/);
  const invalid = run(home, "--year", privateText);
  assert.equal(invalid.status, 1);
  assert.ok(!invalid.stderr.includes(privateText));
  const empty = run(home, "--year", "2026");
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /No readable/);
  assert.equal(empty.stdout, "");
});

test("deduplicates child threads and splits observed tokens by role, including nested agents", () => {
  const collector = createCollector(year);
  const main = [
    meta("main", { source: "cli" }),
    event("user_message"),
    event("collab_agent_spawn_end", { call_id: "a", new_thread_id: "child" }),
    event("sub_agent_activity", { kind: "started", agent_thread_id: "child", event_id: "b" }),
    event("item_completed", { item: { type: "SubAgentActivity", id: "b", kind: "started", agent_thread_id: "child" } }),
    event("collab_agent_spawn_end", { call_id: "failed", new_thread_id: null }),
    entry("response_item", { type: "function_call", call_id: "unconfirmed", name: "spawn_agent" }),
    snapshot(600, 600),
    entry("token_usage_record", { response_id: "mirror", usage: { total_tokens: 600 } }),
  ];
  const child = [
    meta("child", { source: { subagent: { thread_spawn: { parent_thread_id: "main" } } } }),
    event("user_message"),
    event("task_started", { turn_id: "t" }),
    event("item_completed", { item: { type: "CollabAgentToolCall", tool: "spawn_agent", status: "completed", receiver_thread_ids: [privateText] } }),
    snapshot(300, 300),
    event("task_complete", { turn_id: "t" }, afternoon),
  ];
  read(collector, child);
  read(collector, main);
  read(collector, child);
  read(collector, [
    meta(privateText, { thread_source: "subagent", parent_thread_id: "child" }),
    event("turn_started", { turn_id: "one" }),
    event("turn_started", { turn_id: "two" }),
    entry("token_usage_record", { thread_id: privateText, usage: { input_tokens: 80, output_tokens: 20 } }),
    event("turn_aborted", { turn_id: "one" }, afternoon),
    event("turn_complete", { turn_id: "two" }, afternoon),
  ]);
  read(collector, [meta("review", { source: { subagent: "review" } }), snapshot(10, 10)]);
  read(collector, [meta("unknown", {}), snapshot(5, 5)]);
  const report = collector.result();
  assert.deepEqual(report.swarm, {
    spawned: 2, maxInSession: 2, peakParallel: 2, mainTokens: 600, subagentTokens: 400, otherTokens: 15,
  });
  assert.equal(report.prompts, 1);
  assert.equal(report.tokens, 1015);
  assert.equal(JSON.stringify(report).includes(privateText), false);
});

test("overlap is measured within a root, excludes touching or incomplete turns, and clips to the year", () => {
  const collector = createCollector(year);
  const noon = new Date(year, 3, 7, 12, 0).toISOString();
  for (const [id, session_id, from, to] of [
    ["old", "a", previousYear, morning],
    ["first", "a", morning, noon],
    ["second", "a", noon, afternoon],
    ["parallel-but-unrelated", "b", morning, afternoon],
    ["incomplete", "a", morning, null],
    ["entirely-previous-year", "a", previousYear, previousYear],
  ]) {
    read(collector, [
      meta(id, { session_id, thread_source: "subagent" }, from),
      event("task_started", { turn_id: id }, from),
      ...(to ? [event("task_complete", { turn_id: id }, to)] : []),
    ]);
  }
  assert.deepEqual(collector.result().swarm, {
    spawned: 4, maxInSession: 3, peakParallel: 1, mainTokens: null, subagentTokens: null, otherTokens: null,
  });
});

test("does not turn attempted launches into spawns, or absent child usage into zero", () => {
  const c = createCollector(year);
  read(c, [meta("main", { source: "vscode" }), event("user_message"), snapshot(125, 125),
    entry("response_item", { type: "function_call", call_id: "attempt", name: "spawn_agent" })]);
  assert.equal(c.result().swarm, undefined);
  read(c, [meta("m2", { thread_source: "user" }),
    event("collab_agent_spawn_end", { new_thread_id: "child" })]);
  assert.deepEqual(c.result().swarm, {
    spawned: 1, maxInSession: 1, peakParallel: null, mainTokens: 125, subagentTokens: null, otherTokens: null,
  });
  read(c, [meta("child", { source: "subagent" }), snapshot(0, 0)]);
  assert.equal(c.result().swarm.subagentTokens, 0);
});

test("parent evidence identifies a child when its own header has no source", () => {
  const c = createCollector(year);
  read(c, [meta("child", {}), event("user_message"), snapshot(12, 12)]);
  read(c, [meta("root", {}), event("user_message"),
    event("collab_agent_spawn_end", { call_id: "parent-call", new_thread_id: "child" }),
    event("sub_agent_activity", { event_id: "mirror", kind: "started", agent_thread_id: "child" }),
  ]);
  const report = c.result();
  assert.equal(report.sessions, 1);
  assert.equal(report.prompts, 1);
  assert.equal(report.agents, 1);
  assert.equal(report.tools, 1);
  assert.equal(report.swarm.spawned, 1);
  assert.equal(report.swarm.subagentTokens, 12);
});

test("monthly totals follow local time across turns, mirrors, copies and subagents", () => {
  const c = createCollector(year);
  const jan = new Date(year, 0, 31, 23, 59).toISOString();
  const feb = new Date(year, 1, 1, 0, 1).toISOString();
  const mixed = [
    meta("root", { source: "cli" }, jan),
    event("task_started", {turn_id:"a"}, jan),
    event("user_message", {}, jan),
    entry("token_usage_record", {turn_id:"a",response_id:"r",usage:{total_tokens:240}},jan),
    snapshot(240,240,feb),
    snapshot(310,70,feb),
    entry("token_usage_record", {turn_id:"a",response_id:"r",usage:{total_tokens:240}},feb)
  ];
  read(c,mixed);
  read(c,mixed);
  read(c,[meta("child",{source:"subagent",session_id:"root"},feb),snapshot(30,30,feb)]);
  const report=c.result();
  assert.deepEqual(report.monthlyTokens,[240,100,0,0,0,0,0,0,0,0,0,0]);
  assert.equal(report.tokens,340);
  assert.equal(createCollector(year).result().monthlyTokens,undefined);
});

test("monthly reconciliation keeps the larger source when snapshots span several records",()=>{
  const c=createCollector(year);
  read(c,[
    meta("main",{source:"cli"}),
    entry("token_usage_record",{usage:{total_tokens:10}}),
    entry("token_usage_record",{usage:{total_tokens:20}}),
    snapshot(40,40,afternoon),
  ]);
  assert.equal(c.result().monthlyTokens[3],40);
  assert.equal(c.result().tokens,40);
});

test("ranks three uniquely attributable turns across files and keeps excerpts out of JSON", () => {
  const collector = createCollector(year, {captureExcerpts:true});
  const response = (id,n) => entry("token_usage_record",{response_id:id,usage:{total_tokens:n}});
  const start = (turn_id) => event("task_started",{turn_id});
  const first = [
    meta("first",{source:"cli",model:"gpt-5.4"}),
    start("a"),event("user_message",{message:privateText}),
    snapshot(60,60),response("one",60),response("one",60),response("two",30),
    start("b"),event("user_message",{message:"ambiguous"}),event("user_message",{message:"extra"}),response("three",1000),
    start("c"),entry("response_item",{type:"message",role:"user",content:[{type:"input_text",text:"Legacy entry"}]}),response("four",40),
    start("d"),event("user_message",{message:"Small"}),response("five",5),
    start("e"),event("user_message",{message:"Hidden"}),response("six",22),
  ];
  read(collector,first);
  read(collector,first);
  read(collector,[meta("second",{source:"vscode"}),start("a"),
    event("item_completed",{item:{type:"UserMessage",id:"m",content:[{type:"text",text:"Newest entry"}]}}),
    response("seven",80)]);
  read(collector,[meta("agent",{thread_source:"subagent"}),start("a"),event("user_message",{message:"agent"}),response("eight",8000)]);
  const {report,excerpts}=collector.preview();
  assert.deepEqual(report.topPrompts.map(row=>row.tokens),[90,80,40]);
  assert.deepEqual(excerpts,[privateText,"Newest entry","Legacy entry"]);
  assert.equal(report.tokens,9237);
  assert.deepEqual(collector.result(),report);
  assert.ok(!JSON.stringify(report).includes(privateText));
  const noText=createCollector(year);
  read(noText,first);
  assert.deepEqual(noText.preview().excerpts,[]);
  assert.ok(!JSON.stringify(noText.result()).includes(privateText));
});

test("skips unscoped, inherited, prior-year and unresolved usage when ranking",()=>{
  const c=createCollector(year);
  read(c,[meta("unknown"),event("user_message"),snapshot(15,15)]);
  read(c,[meta("other"),event("task_started",{turn_id:"a"}),event("user_message"),
    event("task_started",{turn_id:"b"}),event("user_message"),snapshot(500,20)]);
  read(c,[meta("earlier",{},previousYear),event("task_started",{turn_id:"early"},previousYear),
    event("user_message",{},previousYear),snapshot(25,25,thisYear)]);
  read(c,[meta("late"),event("task_started",{turn_id:"late"}),snapshot(400,400),event("user_message",{},afternoon)]);
  read(c,[meta("child"),event("task_started",{turn_id:"worker"}),event("user_message"),snapshot(6000,6000)]);
  read(c,[meta("parent"),event("collab_agent_spawn_end",{new_thread_id:"child"})]);
  assert.equal(c.result().topPrompts,undefined);
  assert.equal(c.result().tokens,6940);
});

test("the command line exports ranked counts without any prompt excerpts",async t=>{
  const home=await sandbox(t);
  await mkdir(join(home,"sessions"));
  const lines=[meta("cli",{source:"cli"}),event("task_started",{turn_id:"q"}),event("user_message",{message:privateText}),snapshot(130,130)];
  await writeFile(join(home,"sessions","rollout.jsonl"),lines.map(JSON.stringify).join("\n"));
  const output=run(home,"--year","2026");
  assert.equal(output.status,0);
  const r=JSON.parse(output.stdout);
  assert.equal(r.topPrompts[0].tokens,130);
  assert.deepEqual(Object.keys(r.topPrompts[0]).sort(),["day","model","tokens"]);
  assert.ok(!output.stdout.includes(privateText));
});

test("runtime merges overlapping turns per thread, counts parallel agents, and ignores internal work", () => {
  const c = createCollector(year);
  const hour = 3600000;
  const at = n => new Date(Date.parse(morning) + n * hour).toISOString();
  const main = [
    meta("main", { source: "cli" }), event("user_message"),
    event("task_started", { turn_id: "a" }),
    event("task_complete", { turn_id: "a", duration_ms: 2 * hour }, at(2)),
    event("task_complete", { turn_id: "a", duration_ms: 2 * hour }, at(3)),
    event("turn_started", { turn_id: "b" }, at(1)),
    event("turn_aborted", { turn_id: "b" }, at(3)),
    event("turn_started", { turn_id: "c" }, at(4)),
    event("turn_complete", { turn_id: "c" }, at(5)),
    event("task_started", { turn_id: "unfinished" }, at(6)),
    event("collab_agent_spawn_end", { new_thread_id: "child", call_id: "call" }),
  ];
  read(c, main);
  read(c, main);
  for (const [id, source] of [["child", "cli"], ["child2", "subagent"], ["review", { subagent: "review" }]]) {
    read(c, [meta(id, { source }), event("turn_complete", { turn_id: id, duration_ms: 2 * hour }, at(2))]);
  }
  assert.deepEqual(c.result().runtime, { mainMs: 4 * hour, subagentMs: 4 * hour });
  assert.equal(c.result().tokens, null);
});

test("runtime respects year boundaries, explicit durations, and absent timing", () => {
  const c = createCollector(year);
  read(c, [meta("only", { source: "cli" }), event("user_message"),
    event("task_complete", { turn_id: "missing" }),
    event("task_complete", { turn_id: "bad", duration_ms: -5 }),
    event("task_started", { turn_id: "open" })]);
  assert.equal(c.result().runtime, undefined);
  read(c, [meta("older", { source: "cli" }, previousYear),
    event("turn_started", { turn_id: "cross-year" }, previousYear),
    event("turn_complete", { turn_id: "cross-year" }, thisYear),
    event("task_started", { turn_id: "later" }, morning),
    event("task_complete", { turn_id: "later", duration_ms: 1600 }, afternoon)]);
  assert.deepEqual(c.result().runtime, { mainMs: 61600, subagentMs: null });
});
