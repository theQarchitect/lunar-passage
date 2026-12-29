#!/usr/bin/env node
// Node integration smoke test for the zero-import Blood v3 Wasm. It verifies
// exact protocol fixtures, required-count behavior, rejection semantics, and
// replay determinism, then writes smoke/report.json.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const wasmPath = path.join(root, 'target', 'lunar_passage_v3.wasm');
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures.json'), 'utf8'));
const bytes = fs.readFileSync(wasmPath);
const checks = [];
let ex;
let dv;
const refresh = () => { dv = new DataView(ex.memory.buffer); };
function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  if (!ok) throw new Error(`${name}: ${detail}`);
}
const alloc = (words) => { const p = ex.blood_alloc(words * 4, 4) >>> 0; refresh(); return p; };
function invoke(name, seed, commands, capacity) {
  const cmdPtr = alloc(Math.max(2, commands.length * 2));
  commands.forEach(([action, parameter], i) => {
    dv.setUint32(cmdPtr + i * 8, action, true);
    dv.setUint32(cmdPtr + i * 8 + 4, parameter, true);
  });
  const outPtr = alloc(capacity);
  const ret = ex[name](seed.lo, seed.hi, cmdPtr, commands.length, outPtr, capacity);
  refresh();
  return { ret, ptr: outPtr };
}
const words = (ptr, count) => Array.from({ length: count }, (_, i) => dv.getUint32(ptr + i * 4, true));
const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function expectWords(name, actual, expected) {
  record(name, equal(actual, expected), equal(actual, expected) ? `${actual.length} words` : `expected ${JSON.stringify(expected)} got ${JSON.stringify(actual)}`);
}
function observe(seed, commands, capacity = 64) {
  const result = invoke('lp_v3_observe', seed, commands, capacity);
  return { ret: result.ret, words: words(result.ptr, capacity) };
}
function legal(seed, commands, capacity = 64) {
  const result = invoke('lp_v3_legal_actions', seed, commands, capacity);
  return { ret: result.ret, words: words(result.ptr, capacity) };
}
function history(seed, commands, capacity = 64) {
  const result = invoke('lp_v3_history', seed, commands, capacity);
  return { ret: result.ret, words: words(result.ptr, capacity) };
}
function sentinelCall(name, seed, commands, capacity) {
  const cmdPtr = alloc(Math.max(2, commands.length * 2));
  commands.forEach(([action, parameter], i) => {
    dv.setUint32(cmdPtr + i * 8, action, true);
    dv.setUint32(cmdPtr + i * 8 + 4, parameter, true);
  });
  const outPtr = alloc(capacity);
  const sentinel = 0xdeadbeef;
  for (let i = 0; i < capacity; i++) dv.setUint32(outPtr + i * 4, sentinel, true);
  const ret = ex[name](seed.lo, seed.hi, cmdPtr, commands.length, outPtr, capacity);
  refresh();
  return { ret, untouched: words(outPtr, capacity).every((v) => v === sentinel) };
}

(async () => {
  const module = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(module);
  record('zero imports', imports.length === 0, JSON.stringify(imports));
  const instance = await WebAssembly.instantiate(module, {});
  ex = instance.exports;
  if (typeof ex.__wasm_call_ctors === 'function') ex.__wasm_call_ctors();
  refresh();
  const requiredExports = ['lp_v3_abi_version', 'lp_v3_rules_version', 'lp_v3_content_version', 'lp_v3_max_commands', 'lp_v3_observe', 'lp_v3_legal_actions', 'lp_v3_history'];
  for (const name of requiredExports) record(`export ${name}`, typeof ex[name] === 'function', typeof ex[name]);
  record('versions', ex.lp_v3_abi_version() === 3 && ex.lp_v3_rules_version() === 3 && ex.lp_v3_content_version() === 1 && ex.lp_v3_max_commands() === 160,
    `${ex.lp_v3_abi_version()}/${ex.lp_v3_rules_version()}/${ex.lp_v3_content_version()} max=${ex.lp_v3_max_commands()}`);

  const seed = fixture.seed;
  const initial = observe(seed, fixture.initial.commands);
  record('initial observe count', initial.ret === 64, `ret=${initial.ret}`);
  expectWords('initial observe fixture', initial.words, fixture.initial.observe);
  const initialLegal = legal(seed, fixture.initial.commands);
  record('initial legal count', initialLegal.ret === 11, `ret=${initialLegal.ret}`);
  expectWords('initial legal fixture', initialLegal.words.slice(0, initialLegal.ret), fixture.initial.legal);
  const initialHistory = history(seed, fixture.initial.commands);
  record('initial history count', initialHistory.ret === 1, `ret=${initialHistory.ret}`);
  expectWords('initial history fixture', initialHistory.words.slice(0, initialHistory.ret), fixture.initial.history);

  const mission = observe(seed, fixture.mission.commands);
  record('mission observe count', mission.ret === 64, `ret=${mission.ret}`);
  expectWords('mission observe fixture', mission.words, fixture.mission.observe);
  const missionHistory = history(seed, fixture.mission.commands, 1 + fixture.mission.commands.length * 8);
  record('mission history count', missionHistory.ret === fixture.mission.history.length, `ret=${missionHistory.ret}`);
  expectWords('mission history fixture', missionHistory.words.slice(0, missionHistory.ret), fixture.mission.history);
  const missionLegal = legal(seed, fixture.mission.commands);
  record('mission legal terminal', missionLegal.ret === 1 && missionLegal.words[0] === 0, `ret=${missionLegal.ret} count=${missionLegal.words[0]}`);

  const observeShort = sentinelCall('lp_v3_observe', seed, fixture.mission.commands, 63);
  record('observe short capacity', observeShort.ret === 64 && observeShort.untouched, `ret=${observeShort.ret} untouched=${observeShort.untouched}`);
  const legalShort = sentinelCall('lp_v3_legal_actions', seed, fixture.initial.commands, 5);
  record('legal required count', legalShort.ret === 11 && legalShort.untouched, `ret=${legalShort.ret} untouched=${legalShort.untouched}`);
  const historyShort = sentinelCall('lp_v3_history', seed, fixture.mission.commands, 100);
  record('history required count', historyShort.ret === fixture.mission.history.length && historyShort.untouched, `ret=${historyShort.ret} untouched=${historyShort.untouched}`);

  const invalidCases = [
    { name: 'invalid action 0', command: [0, 0], failure: 2 },
    { name: 'invalid action 57', command: [57, 0], failure: 2 },
    { name: 'invalid action 128', command: [128, 0], failure: 2 },
    { name: 'invalid parameter 101', command: [13, 101], failure: 3 },
    { name: 'invalid parameter on enum action', command: [1, 1], failure: 3 },
    { name: 'illegal phase action', command: [33, 0], failure: 4 },
  ];
  for (const testCase of invalidCases) {
    const result = observe(seed, [testCase.command]);
    record(testCase.name, result.ret === 0 && result.words[3] === 0 && result.words[55] === testCase.failure,
      `ret=${result.ret} valid=${result.words[3]} failure=${result.words[55]}`);
    record(`${testCase.name} legal/history`, legal(seed, [testCase.command]).ret === 0 && history(seed, [testCase.command]).ret === 0, 'rejected');
  }
  const tooMany = Array.from({ length: 161 }, () => [1, 0]);
  record('too many commands', observe(seed, tooMany).ret === 0, 'ret=0');

  const replayA = observe(seed, fixture.mission.commands);
  const replayB = observe(seed, fixture.mission.commands);
  expectWords('replay determinism', replayA.words, replayB.words);
  const historyA = history(seed, fixture.mission.commands, 1 + fixture.mission.commands.length * 8);
  const historyB = history(seed, fixture.mission.commands, 1 + fixture.mission.commands.length * 8);
  expectWords('history determinism', historyA.words.slice(0, historyA.ret), historyB.words.slice(0, historyB.ret));
  const lastRecordStart = 1 + (fixture.mission.commands.length - 1) * 8;
  record('digest chain', mission.words[37] === fixture.mission.history[lastRecordStart + 7]
    && mission.words[38] === fixture.mission.observe[38], `low=${mission.words[37]} record=${fixture.mission.history[lastRecordStart + 7]}`);

  const wideSeed = { lo: 0x89abcdef, hi: 0x01234567 };
  const wideA = observe(wideSeed, []);
  const wideB = observe(wideSeed, []);
  record('seed_hi deterministic', wideA.ret === 64 && equal(wideA.words, wideB.words), `ret=${wideA.ret}`);
  record('seed_hi changes digest', wideA.words[37] !== fixture.initial.observe[37] || wideA.words[38] !== fixture.initial.observe[38],
    `${wideA.words[37]}/${wideA.words[38]} vs ${fixture.initial.observe[37]}/${fixture.initial.observe[38]}`);

  const report = {
    ok: true,
    wasm: {
      path: 'game-core-v3/target/lunar_passage_v3.wasm',
      bytes: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      imports,
      exports: Object.keys(ex).sort(),
    },
    versions: {
      abi: ex.lp_v3_abi_version(),
      rules: ex.lp_v3_rules_version(),
      content: ex.lp_v3_content_version(),
      max_commands: ex.lp_v3_max_commands(),
    },
    fixture: {
      seed,
      mission_commands: fixture.mission.commands.length,
      revision: fixture.mission.observe[5],
      phase: fixture.mission.observe[4],
      ending: fixture.mission.observe[32],
      debrief_cause: fixture.mission.observe[47],
      history_words: fixture.mission.history.length,
      digest: [fixture.mission.observe[37], fixture.mission.observe[38]],
    },
    checks,
  };
  const reportPath = path.join(__dirname, 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(`ok: ${checks.length} checks, ${bytes.length} wasm bytes, sha256=${report.wasm.sha256}`);
  console.log(`fixture: ${fixture.mission.commands.length} commands, revision=${report.fixture.revision}, ending=${report.fixture.ending}, history_words=${report.fixture.history_words}`);
  console.log(`report: ${reportPath}`);
})().catch((error) => {
  const reportPath = path.join(__dirname, 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ ok: false, error: String(error), checks }, null, 2) + '\n');
  console.error(error);
  process.exit(1);
});