'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const sync = fs.readFileSync('quolab-nexus-repo-sync.js', 'utf8');
  const start = sync.indexOf('async function request(path, opts)');
  const end = sync.indexOf('function checkSize', start);
  assert(start >= 0 && end > start, 'RepoSync request function must exist');
  const requestSource = sync.slice(start, end) + '\nglobalThis.testRequest = request;';
  let calls = 0;
  const context = vm.createContext({
    CFG: { url: 'https://example.invalid', key: 'test-key' },
    AbortController, setTimeout, clearTimeout,
    fetch: async () => {
      calls++;
      return calls === 1
        ? { status: 503, ok: false, text: async () => '{}' }
        : { status: 200, ok: true, text: async () => '[{"id":"project-1"}]' };
    }
  });
  vm.runInContext(requestSource, context, { timeout: 1000 });
  const rows = await context.testRequest('repo_items', { timeout: 1000 });
  assert.equal(calls, 2, 'GET should retry a transient 503 exactly once');
  assert.equal(rows[0].id, 'project-1');

  let timeoutCalls = 0;
  context.fetch = (_url, options) => new Promise((_resolve, reject) => {
    timeoutCalls++;
    options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  let timeoutError;
  try { await context.testRequest('repo_items', { timeout: 10 }); } catch (error) { timeoutError = error; }
  assert.match(timeoutError && timeoutError.message, /timed out/i);
  assert.equal(timeoutCalls, 2, 'Each retry must use a fresh AbortController and bounded timeout');

  const projects = fs.readFileSync('quolab-nexus-projects.html', 'utf8');
  const applyStart = projects.indexOf('function applyRows(rows,err)');
  const applyEnd = projects.indexOf('function reload()', applyStart);
  assert(applyStart >= 0 && applyEnd > applyStart, 'Projects applyRows handler must exist');
  const stateContext = vm.createContext({
    RepoSync: { getCached: () => [] },
    fromRow: row => row,
    render: () => {},
    loading: true,
    items: [],
    loadError: null,
    loadWatchdog: null
  });
  vm.runInContext(projects.slice(applyStart, applyEnd) + '\napplyRows(null, new Error("network down"));', stateContext);
  assert.equal(stateContext.loading, false, 'Failed cloud response must clear the loading state');
  assert(stateContext.loadError, 'Failed cloud response must expose an error state');

  const watchdogStart = projects.indexOf('function armLoadWatchdog()');
  const watchdogEnd = projects.indexOf('function reload()', watchdogStart);
  assert(watchdogStart >= 0 && watchdogEnd > watchdogStart, 'Projects loading watchdog must exist');
  let watchdogCallback = null, watchdogDelay = 0, rendered = 0;
  const watchdogContext = vm.createContext({
    loading: true, loadError: null, loadWatchdog: null,
    setTimeout: (fn, ms) => { watchdogCallback = fn; watchdogDelay = ms; return 7; },
    clearTimeout: () => {},
    render: () => { rendered++; }
  });
  vm.runInContext(projects.slice(watchdogStart, watchdogEnd) + String.fromCharCode(10) + 'armLoadWatchdog();', watchdogContext);
  assert.equal(watchdogDelay, 20000, 'Watchdog should allow the bounded network retries to finish');
  assert.equal(typeof watchdogCallback, 'function');
  watchdogCallback();
  assert.equal(watchdogContext.loading, false, 'Watchdog must clear the loading state even if callback never arrives');
  assert(watchdogContext.loadError, 'Watchdog must expose a timeout error');
  assert.equal(rendered, 1, 'Watchdog must render the recovery state');

  const legacyStart = projects.indexOf('function getLegacyProjects()');
  const legacyEnd = projects.indexOf('function applyRows(rows,err)', legacyStart);
  assert(legacyStart >= 0 && legacyEnd > legacyStart, 'Projects must include the previous QCOL local-storage migration');
  const legacySource = projects.slice(legacyStart, legacyEnd) +
    '\nglobalThis.testLegacyCandidates=legacyImportCandidates; globalThis.testLegacyMigration=migrateLegacyProjects;';
  const oldProjects = [{ id:'old-notebook-7', title:'Legacy Notebook', type:'nb', desc:'Recovered cells', tags:'legacy', size:2, time:5,
    cells:[{ id:'old-cell', type:'code', code:'print(7)', output:'', exec_count:null }] }];
  const imported = [];
  const legacyContext = vm.createContext({
    localStorage:{ getItem:key=>key==='qcol_projs'?JSON.stringify(oldProjects):null },
    items:[], isFounder:true, curUser:{name:'Founder'}, cfg:{}, refreshFn:null,
    confirm:()=>true, notify:()=>{}, render:()=>{}, applyRows:()=>{},
    RepoSync:{
      getFounderKey:()=>'', create:async item=>{imported.push(item);return 'cloud-id';},
      list:async()=>[], verifyFounder:async()=>true, setFounderKey:()=>{}, clearFounderKey:()=>{}
    }
  });
  vm.runInContext(legacySource, legacyContext, { timeout:1000 });
  assert.equal(legacyContext.testLegacyCandidates().length,1,'Previous QCOL projects must be detected when not in Supabase');
  await legacyContext.testLegacyMigration();
  assert.equal(imported.length,1,'Founder-approved legacy notebook must be imported into Supabase');
  assert.equal(imported[0].kind,'nb');
  assert.equal(imported[0].content[0].code,'print(7)','Legacy notebook cells must be preserved');
  assert.match(imported[0].slug,/^legacy-qcol-/,'Imported legacy records need a stable duplicate-safe slug');
  assert.equal(legacyContext.localStorage.getItem('qcol_projs'),JSON.stringify(oldProjects),'Original local data must remain as a backup');

  console.log('PASS: project retry, per-attempt timeout, watchdog recovery, and legacy QCOL migration');
})().catch(error => { console.error(error); process.exitCode = 1; });
