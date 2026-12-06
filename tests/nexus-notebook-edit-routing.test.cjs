'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const shell = fs.readFileSync('index.html', 'utf8');
const projects = fs.readFileSync('quolab-nexus-projects.html', 'utf8');
const notebook = fs.readFileSync('quolab-nexus-quantum-notebook.html', 'utf8');
const core = fs.readFileSync('quolab-nexus-core.js', 'utf8');

assert.match(projects, /type:'OPENQ_OPEN_NB_EDIT'/,
  'Projects must emit the exact edit protocol consumed by the shell');
assert.match(projects, /type:'OPENQ_OPEN_NB_EXPOSITION'/,
  'Projects must emit the exact exposition protocol consumed by the shell');
assert.match(shell, /d\.type === 'OPENQ_OPEN_NB_EDIT'[\s\S]*?frame\.contentWindow\.postMessage\(\{\s*type:'OPENQ_LOAD_NB'/,
  'The shell must route edit requests to the Quantum Notebook iframe');
assert.match(shell, /nb\.id = repoId;\s*nb\.repo_id = repoId;/,
  'The repository ID must be normalized for notebook persistence');
assert.match(notebook, /d\.type==='OPENQ_LOAD_NB'\) && d\.nb/,
  'Quantum Notebook must accept the edit-mode load message');
assert.match(notebook, /nb\.id\|\|nb\.repo_id\|\|nb\.nbId/,
  'Quantum Notebook must retain the source repository row ID');

console.log('PASS: Projects -> Nexus shell -> Quantum Notebook edit routing and repository ID preservation');
