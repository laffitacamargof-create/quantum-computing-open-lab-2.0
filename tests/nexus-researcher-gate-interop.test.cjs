'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const notebook = fs.readFileSync('quolab-nexus-quantum-notebook.html', 'utf8');
const researcher = fs.readFileSync('quolab-nexus-circuit-researcher.html', 'utf8');
const shell = fs.readFileSync('index.html', 'utf8');

function compileLastInlineScript(html, label) {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1].trim()).filter(Boolean);
  assert(scripts.length, label + ' must contain an inline application script');
  new vm.Script(scripts[scripts.length - 1], { filename: label + '.inline.js' });
}
compileLastInlineScript(notebook, 'Quantum Notebook');
compileLastInlineScript(researcher, 'Circuit Researcher');
compileLastInlineScript(shell, 'Nexus shell');

const coreStart = researcher.indexOf('/*CORE-START*/');
const coreEnd = researcher.indexOf('/*CORE-END*/', coreStart);
assert(coreStart >= 0 && coreEnd > coreStart, 'Researcher simulator core boundaries must exist');
const context = {};
vm.runInNewContext(researcher.slice(coreStart + '/*CORE-START*/'.length, coreEnd) +
  '\nglobalThis.testAPI = { normalizeGate, buildSim, parseCircuit };', context, { timeout: 2000 });
const { normalizeGate, buildSim } = context.testAPI;

const ry = normalizeGate({ g: 'RY', t: [0], p: [Math.PI / 3] }, 1, []);
assert.equal(ry.base, 'RY');
assert(Math.abs(ry.params[0] - Math.PI / 3) < 1e-12);

const u2 = normalizeGate({ g: 'U2', t: [0], p: [0, 0] }, 1, []);
assert.equal(u2.base, 'U');
assert(Math.abs(u2.params[0] - Math.PI / 2) < 1e-12);
assert.equal(u2.params.length, 3);
const u2Snapshot = normalizeGate({ g: 'U2', t: [0], p: [Math.PI / 2, 0, 0] }, 1, []);
assert(Math.abs(u2Snapshot.params[0] - Math.PI / 2) < 1e-12, 'A normalized U2 snapshot must not receive a second default angle');
const u3Run = buildSim({ n: 1, gates: [{ g: 'U3', t: [0], p: [Math.PI, 0, Math.PI] }] });
assert(Math.abs(u3Run.states.at(-1).re[1] - 1) < 1e-12, 'U3 must execute the general three-parameter unitary');

const cu2 = normalizeGate({ g: 'CU2', c: [0], t: [1], p: [0, 0] }, 2, []);
assert.equal(cu2.base, 'U');
assert.deepEqual(Array.from(cu2.c), [0]);
assert(Math.abs(cu2.params[0] - Math.PI / 2) < 1e-12);
const cu3 = normalizeGate({ g: 'CU3', c: [0], t: [1], p: [Math.PI / 3, 0, 0] }, 2, []);
assert.equal(cu3.base, 'U');
assert.equal(cu3.c.length, 1);
const cu3Run = buildSim({ n: 2, init: ['1', '0'], gates: [{ g: 'CU3', c: [0], t: [1], p: [Math.PI, 0, Math.PI] }] });
assert(Math.abs(cu3Run.states.at(-1).re[3] - 1) < 1e-12, 'Controlled U3 must act only when the control is one');
const cu = normalizeGate({ g: 'CU', c: [0], t: [1], p: [0, 0, 0, Math.PI / 2] }, 2, []);
assert.equal(cu.base, 'MATRIX', 'Controlled-U must preserve Qiskit global phase as a controlled 2x2 matrix');

const controlled = buildSim({ n: 2, init: ['1', '0'], gates: [{ g: 'CU2', c: [0], t: [1], p: [0, 0] }] });
assert(Math.abs(controlled.states.at(-1).re[2] - Math.SQRT1_2) < 1e-12);
assert(Math.abs(controlled.states.at(-1).re[3] - Math.SQRT1_2) < 1e-12);
const controlledPhase = buildSim({ n: 2, init: ['1', '0'], gates: [{ g: 'CU', c: [0], t: [1], p: [0, 0, 0, Math.PI / 2] }] });
assert(Math.abs(controlledPhase.states.at(-1).im[2] - 1) < 1e-12, 'Controlled-U global phase must not be discarded');

const sxDg = buildSim({ n: 1, gates: [{ g: 'SXDG', t: [0] }] });
assert(Math.abs(sxDg.states.at(-1).im[0] + 0.5) < 1e-12 && Math.abs(sxDg.states.at(-1).im[1] - 0.5) < 1e-12);
const iswap = buildSim({ n: 2, init: ['0', '1'], gates: [{ g: 'ISWAP', t: [0, 1] }] });
assert(Math.abs(iswap.states.at(-1).im[2] - 1) < 1e-12);
const rxx = buildSim({ n: 2, gates: [{ g: 'RXX', t: [0, 1], p: [Math.PI] }] });
assert(Math.abs(rxx.states.at(-1).im[3] + 1) < 1e-12);
const ryy = buildSim({ n: 2, gates: [{ g: 'RYY', t: [0, 1], p: [Math.PI] }] });
assert(Math.abs(ryy.states.at(-1).im[3] - 1) < 1e-12);
const rzz = buildSim({ n: 2, gates: [{ g: 'RZZ', t: [0, 1], p: [Math.PI] }] });
assert(Math.abs(rzz.states.at(-1).im[0] + 1) < 1e-12);
assert.throws(() => normalizeGate({ g: 'RXX', t: [0, 1] }, 2, []), /needs one finite angle parameter/);

const matrixX = [[0, 1], [1, 0]];
const matrixRun = buildSim({ n: 1, gates: [{ g: 'UNITARY', t: [0], matrix: matrixX }] });
assert(Math.abs(matrixRun.states.at(-1).re[1] - 1) < 1e-12, 'Arbitrary unitary matrix must be simulated');

const opaqueWarnings = [];
const opaque = normalizeGate({ g: 'OPAQUE', t: [0], label: 'custom_ising_gate', reason: 'missing decomposition' }, 1, opaqueWarnings);
assert.equal(opaque, null);
assert.match(opaqueWarnings.join(' '), /custom_ising_gate.*missing decomposition/);

const unresolvedWarnings = [];
const unresolved = normalizeGate({ g: 'RY', t: [0], p: [0], parameterResolved: false, parameterExpression: 'theta' }, 1, unresolvedWarnings);
assert.equal(unresolved, null);
assert.match(unresolvedWarnings.join(' '), /unresolved symbolic parameter theta/i);

const multiControl = normalizeGate({ g: 'MCX', c: [0, 1], t: [2] }, 3, []);
assert.equal(multiControl.base, 'X');
assert.equal(multiControl.c.length, 2);

assert(!notebook.includes("if(g.block)throw new Error('Composite blocks must be opened and decomposed into primitive gates before research.')"),
  'Notebook must not abort all research merely because an imported operation is represented as a visual block');
assert.match(notebook, /const suppliedMatrix=g\.matrix\|\|g\.unitary\|\|g\.operator/,
  'Notebook must pass matrix/unitary/operator representations to Researcher');
assert.match(notebook, /out\.g='OPAQUE'/,
  'Unresolved composite gates must be represented explicitly rather than silently relabelled');
assert.match(notebook, /'ISWAP','RXX','RYY','RZZ'/,
  'Theoretical two-qubit interaction primitives must be mapped to Researcher targets');
assert.match(notebook, /return persistNotebookCloud\(entry,cloudId\)\.then/,
  'Cloud save must return a promise so callers can wait for server confirmation');
assert(!notebook.includes("if(ss)ss.textContent='💾 Saved';"),
  'Notebook must not report cloud-saved before the server confirms it');

assert.match(researcher, /U2:\s*\{\s*b:\s*'U'/, 'Researcher must support U2');
assert.match(researcher, /CU2:\s*\{\s*b:\s*'U',\s*k:\s*1\s*\}/, 'Researcher must support controlled U2');
assert.match(researcher, /RXX:\s*\{\s*b:\s*'RXX'/, 'Researcher must support RXX');
assert.match(researcher, /RYY:\s*\{\s*b:\s*'RYY'/, 'Researcher must support RYY');
assert.match(researcher, /RZZ:\s*\{\s*b:\s*'RZZ'/, 'Researcher must support RZZ');
assert.match(researcher, /rxx:'RXX',ryy:'RYY',rzz:'RZZ'/, 'Framework importer must recognize XX/YY/ZZ rotations');
assert.match(researcher, /iswap:'ISWAP'/, 'Framework importer must recognize iSWAP');
assert.match(researcher, /if\(hasStructured\)\{[\s\S]*?load\(e\.data\.circuit,opts\)[\s\S]*?else if\(imported\)/,
  'A host-supplied structured circuit must take precedence over a potentially lossy source parser');
assert.match(shell, /QUOLAB_RESEARCH_RETURN_SAVE[\s\S]*?OPENQ_RESEARCH_RETURN/,
  'Shell must preserve the researcher return-and-save bridge');

console.log('PASS: RY, U2/CU2/CU3, arbitrary unitary, MCX, opaque gate diagnostics, symbolic-parameter safety, structured-first import, cloud-save confirmation, and inline script syntax');
