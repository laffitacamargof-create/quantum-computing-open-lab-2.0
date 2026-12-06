'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const shell = fs.readFileSync('index.html', 'utf8');
const notebook = fs.readFileSync('quolab-nexus-quantum-notebook.html', 'utf8');
const researcher = fs.readFileSync('quolab-nexus-circuit-researcher.html', 'utf8');

assert.match(notebook, /function openCircuitResearch\(cellId\)[\s\S]*?postCore\('OPENQ_OPEN_CIRCUIT_RESEARCH'/,
  'Quantum Notebook must use the central research handoff');
assert.match(notebook, /if\(p!==undefined\)out\.p=Array\.isArray\(p\)\?p:\[p\]/,
  'Notebook must preserve gate parameters when creating the structured research payload');
assert.equal((researcher.match(/id="btn-return-/g)||[]).length, 1,
  'Researcher must render exactly one return control');
assert.match(researcher, /id="m-play"/,
  'Enlarged Bloch sphere must have its own Play/Pause control');
assert.match(researcher, /id="m-tl"/,
  'Enlarged Bloch sphere must expose a synchronized step timeline');
assert.match(researcher, /\$\('m-play'\)\.onclick\s*=\s*\(\)\s*=>\s*APP\.playing\s*\?\s*pause\(\)\s*:\s*play\(\)/,
  'Enlarged Bloch sphere Play/Pause must drive the shared circuit playback');
assert.match(researcher, /modalTimeline\.value = k/,
  'Enlarged Bloch timeline must follow the active circuit step');
assert.match(researcher, /const angle = Math\.acos\(dot\)/,
  'Bloch-vector animation must use smooth spherical interpolation between calculated step states');
assert.match(researcher, /function resetStandaloneResearch\(\)[\s\S]*?returnTo:null[\s\S]*?gates:\[\]/,
  'Direct menu access must reset to an empty standalone research session');
assert.match(researcher, /QUOLAB_RESEARCH_RESET_STANDALONE/,
  'Researcher must accept the shell standalone-reset signal');
assert.match(researcher, /RY:\s*\{\s*b:\s*'RY'/,
  'Researcher must recognize RY as a supported gate');
assert.match(researcher, /if\(hasStructured\)\{[\s\S]*?load\(e\.data\.circuit,opts\)/,
  'Researcher must prioritize the complete normalized circuit over its partial source parser');
assert.match(researcher, /\$\('btn-return-save'\)\.style\.display\s*=\s*RESEARCH_SESSION\.returnTo\s*\?\s*''\s*:\s*'none'/,
  'Return & Save must be shown when a calling tool is registered');
assert.match(shell, /QUOLAB_RESEARCH_HANDOFF_PENDING[\s\S]*?nav\('circuit-researcher'\)/,
  'A tool handoff must be distinguished from direct menu navigation');
assert.match(shell, /QUOLAB_RESEARCH_STANDALONE_PENDING[\s\S]*?QUOLAB_RESEARCH_RESET_STANDALONE/,
  'Direct menu navigation must clear stale Researcher state');
assert.match(shell, /const requestedReturn = String\(d\.returnTo \|\| ''\)[\s\S]*?\|\| moduleOf\(e\.source\)/,
  'Shell must resolve the calling tool for the researcher return route');
assert.match(shell, /if \(d\.type === 'QUOLAB_RESEARCH_RETURN_SAVE'\)[\s\S]*?OPENQ_RESEARCH_RETURN/,
  'Shell must save the research snapshot and send it back to the originating tool');
assert.match(shell, /function navigateResearchReturn\(target\)[\s\S]*?_navStack\.pop\(\)[\s\S]*?_backing = true[\s\S]*?nav\(destination\)/,
  'Returning from Researcher must remove the stale handoff history entry');
assert.match(shell, /navigateResearchReturn\(ctx\.screen\)/,
  'Return & Save must restore the exact source without leaving Researcher in back history');
assert.match(shell, /if \(d\.type === 'OPENQ_ARCHITECT_EDIT_READY'\)[\s\S]*?pending\.handoffId/,
  'Shell must wait for Open Lab to acknowledge a Notebook edit handoff');
assert.match(shell, /if \(d\.type === 'OPENQ_CIRCUIT_RETURNED'\)[\s\S]*?pending\.handoffId/,
  'Shell must wait for Notebook to acknowledge a returned circuit');
assert.match(shell, /\['OPENQ_RESEARCH_READY','QUOLAB_RESEARCH_READY','NEXUS_RESEARCH_READY'\][\s\S]*?__QUOLAB_PENDING_RESEARCH/,
  'Shell must accept early Researcher readiness messages before protocol-core normalization');

assert.match(notebook, /cell\.researchSnapshot=d\.snapshot;[\s\S]*?saveCurrentNb\(false\)/,
  'Notebook must persist the returned research snapshot on its originating cell');

console.log('PASS: Notebook -> Researcher structured RY import, Return & Save routing, and snapshot persistence');
