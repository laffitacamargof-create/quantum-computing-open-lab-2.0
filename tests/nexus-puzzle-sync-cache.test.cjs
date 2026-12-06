'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const puzzle = fs.readFileSync('quolab-nexus-quantum-puzzle.html', 'utf8');
const shell = fs.readFileSync('index.html', 'utf8');

assert.match(puzzle, /window\.window\.window\.NEXUS_MODULE_BUILD\s*=\s*['"]([^'"]+)['"]/,
  'Quantum Puzzle must declare the ecosystem module build');
assert.match(puzzle, /const\s+syncBuild\s*=\s*window\.NEXUS_MODULE_BUILD\s*\|\|\s*new URLSearchParams\(location\.search\)\.get\(['"]v['"]\)/,
  'Quantum Sync must use the current build, with the iframe query as fallback');
assert.match(puzzle, /const\s+syncModuleUrl\s*=\s*['"]\.\/quolab-nexus-quantum-sync\.js\?v=['"]\s*\+\s*encodeURIComponent\(syncBuild\)/,
  'Quantum Sync import must carry the cache-busting build identifier');
assert.match(puzzle, /await import\(syncModuleUrl\)/,
  'Quantum Puzzle must import the cache-busted Quantum Sync module');

assert.match(puzzle, /id="studioIframe"[^>]*src="about:blank"/,
  'The nested Studio iframe must not start from a stale hard-coded URL');
assert.match(puzzle, /const\s+studioBuild\s*=\s*window\.NEXUS_MODULE_BUILD\s*\|\|\s*new URLSearchParams\(location\.search\)\.get\(['"]v['"]\)/,
  'The nested Studio must use the shared ecosystem build');
assert.match(puzzle, /studioIframe\.src\s*=\s*['"]quolab-nexus-app-studio\.html\?v=['"]\s*\+\s*encodeURIComponent\(studioBuild\)/,
  'The nested Studio URL must carry the cache-busting build identifier');

assert.match(puzzle, /document\.write\(['"]<script defer src="quolab-nexus-keyboard\.js\?v=['"]\+encodeURIComponent\(window\.NEXUS_MODULE_BUILD/,
  'The Puzzle keyboard module must use the same build identifier');
assert.doesNotMatch(puzzle, /(?:quolab-nexus-quantum-sync\.js|quolab-nexus-app-studio\.html|quolab-nexus-keyboard\.js)\?v=202611/,
  'Quantum Puzzle must not retain stale fixed November cache keys');

const htmlFiles = fs.readdirSync('.').filter(file => /^quolab-nexus-.*\.html$/.test(file));
const keyboardPages = htmlFiles.filter(file => fs.readFileSync(file, 'utf8').includes('quolab-nexus-keyboard.js'));
for (const file of keyboardPages) {
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /document\.write\(['"]<script defer src="quolab-nexus-keyboard\.js\?v=['"]\+encodeURIComponent\(window\.NEXUS_MODULE_BUILD/,
    file + ' must load the keyboard asset with the shared module build');
  assert.doesNotMatch(html, /quolab-nexus-keyboard\.js\?v=202611/,
    file + ' must not retain a stale keyboard cache key');
}
const shellBuild = shell.match(/NEXUS_BUILD\s*=\s*['"]([^'"]+)['"]/);
assert.ok(shellBuild, 'The shell must define NEXUS_BUILD');
for (const file of keyboardPages) {
  const html = fs.readFileSync(file, 'utf8');
  const moduleBuild = html.match(/NEXUS_MODULE_BUILD\s*=\s*['"]([^'"]+)['"]/);
  assert.ok(moduleBuild, file + ' must define NEXUS_MODULE_BUILD');
  assert.equal(moduleBuild[1], shellBuild[1], file + ' must share the shell build identifier');
  assert.ok(html.search(/NEXUS_MODULE_BUILD\s*=/) < html.indexOf('quolab-nexus-keyboard.js'), file + ' must define the build before loading the keyboard asset');
}
assert.match(shell, /document\.write\(['"]<script defer src="quolab-nexus-keyboard\.js\?v=['"]\+encodeURIComponent\(NEXUS_BUILD\)/,
  'The main shell keyboard asset must use the shell build identifier');
assert.doesNotMatch(shell, /quolab-nexus-keyboard\.js\?v=202611/,
  'The main shell must not retain a stale keyboard cache key');

assert.match(puzzle, /let\s+currentUser\s*=\s*null/,
  'Quantum Puzzle must define its user binding before sync callbacks run');
assert.match(puzzle, /window\.showNotification\s*=\s*showNotification/,
  'Quantum Puzzle must expose notifications to the asynchronous sync initializer');
console.log('PASS: QuOLab shell and Puzzle assets follow the shared ecosystem build');
