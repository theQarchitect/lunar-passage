#!/usr/bin/env node
// Regenerate exact protocol fixtures from the built Wasm. This is a development
// helper; smoke.cjs only reads the checked-in fixture and never regenerates it.
const fs = require('fs');
const path = require('path');

const wasmPath = path.join(__dirname, '..', 'target', 'lunar_passage_v3.wasm');
const bytes = fs.readFileSync(wasmPath);
let ex;
let dv;
const refresh = () => { dv = new DataView(ex.memory.buffer); };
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

const missionCommands = [];
const add = (action, parameter = 0) => missionCommands.push([action, parameter]);
[1, 3, 6, 7, 9, 10].forEach((a) => add(a));
add(11); add(13, 100); add(12); add(50); add(16);
add(17, 100); add(18); add(19); add(23, 100); add(25); add(28, 100); add(31, 100); add(34, 100); add(33, 100);
add(36); add(38); add(38); add(37); add(37); add(41, 100);
add(39); add(39); add(38); add(38); add(38); add(38); add(37); add(37); add(40); add(37); add(42, 100);
add(39); add(38); add(39); add(39); add(43, 100);
add(40); add(40); add(40); add(40); add(40); add(40); add(45); add(46);
add(51); add(52, 100); add(53, 100); add(54, 100); add(55);

(async () => {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  ex = instance.exports;
  if (typeof ex.__wasm_call_ctors === 'function') ex.__wasm_call_ctors();
  refresh();
  const seed = { lo: 42, hi: 0 };
  const initialObserve = invoke('lp_v3_observe', seed, [], 64);
  const initialLegal = invoke('lp_v3_legal_actions', seed, [], 64);
  const initialHistory = invoke('lp_v3_history', seed, [], 64);
  const missionObserve = invoke('lp_v3_observe', seed, missionCommands, 64);
  const missionHistory = invoke('lp_v3_history', seed, missionCommands, 1 + missionCommands.length * 8);
  const missionLegal = invoke('lp_v3_legal_actions', seed, missionCommands, 64);
  if (initialObserve.ret !== 64 || missionObserve.ret !== 64) throw new Error('observe failed');
  if (missionHistory.ret !== 1 + missionCommands.length * 8) throw new Error('history failed');
  if (missionLegal.ret !== 1) throw new Error('expected terminal legal count');
  const fixture = {
    protocol: 3,
    rules: 3,
    content: 1,
    seed,
    initial: {
      commands: [],
      observe: words(initialObserve.ptr, 64),
      legal: words(initialLegal.ptr, initialLegal.ret),
      history: words(initialHistory.ptr, initialHistory.ret),
    },
    mission: {
      commands: missionCommands,
      observe: words(missionObserve.ptr, 64),
      legal: words(missionLegal.ptr, missionLegal.ret),
      history: words(missionHistory.ptr, missionHistory.ret),
    },
  };
  const out = path.join(__dirname, 'fixtures.json');
  fs.writeFileSync(out, JSON.stringify(fixture, null, 2) + '\n');
  console.log(`wrote ${out}`);
  console.log(`mission commands=${missionCommands.length} revision=${fixture.mission.observe[5]} ending=${fixture.mission.observe[32]} history_words=${fixture.mission.history.length}`);
})().catch((error) => { console.error(error); process.exit(1); });