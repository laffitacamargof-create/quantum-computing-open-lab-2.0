'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const noise = fs.readFileSync('quolab-nexus-noise.js', 'utf8');
  const shellPage = fs.readFileSync('index.html', 'utf8');
  const projectsPage = fs.readFileSync('quolab-nexus-projects.html', 'utf8');
  const notebookPage = fs.readFileSync('quolab-nexus-quantum-notebook.html', 'utf8');
  const architectPage = fs.readFileSync('quolab-nexus-architect.html', 'utf8');
  const sharedBuildMatch = shellPage.match(/const NEXUS_BUILD = '([^']+)'/);
  assert.ok(sharedBuildMatch, 'The shell must declare its active runtime build');
  const sharedBuild = sharedBuildMatch[1];
  assert.match(shellPage, new RegExp("const NEXUS_BUILD = '" + sharedBuild + "'"));
  for (const page of [projectsPage, notebookPage, architectPage]) {
    assert.ok(page.includes("NEXUS_MODULE_BUILD = '" + sharedBuild + "'"),
      'Projects, Notebook and Architect must share the shell cache-busting build');
  }
  assert.doesNotMatch(notebookPage, /nb-cloud-grid|nb-cloud-status|refreshCloudNbs|loadCloudNotebook|SHARED CLOUD NOTEBOOKS/,
    'Quantum Notebook must not display or fetch the public Projects notebook catalogue');
  assert.match(projectsPage, /RepoSync\.list\(\)/,
    'Projects must own and load the shared repository catalogue from the database');
  assert.match(projectsPage, /async function execProj\(id\)[\s\S]*RepoSync\.getContent\(id/,
    'Opening a notebook from Projects must read its complete content from the database');
  assert.match(projectsPage, /async function editProj\(id\)[\s\S]*RepoSync\.getContent\(id/,
    'Editing a notebook from Projects must read its complete content from the database');
  assert.match(projectsPage, /type:'OPENQ_OPEN_NB_EXPOSITION'/,
    'Projects must use the shell-supported read-only notebook route');
  assert.match(projectsPage, /type:'OPENQ_OPEN_NB_EDIT'/,
    'Projects must use the shell-supported notebook editor route');
  assert.match(shellPage, /d\.type === 'OPENQ_OPEN_NB_EDIT'/,
    'The shell must route Projects edit requests into Quantum Notebook');
  assert.match(shellPage, /d\.type === 'OPENQ_OPEN_NB_EXPOSITION'/,
    'The shell must route Projects open requests into Quantum Notebook exposition mode');
  assert.match(notebookPage, /if\(!isExpo\)window\.__QNEXUS_CLOUD_NOTEBOOK_ID=nb\.id/,
    'The notebook editor must retain the selected repository ID for subsequent database saves');
  assert.match(notebookPage, /RepoSync\.ownKey\(id\)\|\|\(RepoSync\.getFounderKey&&RepoSync\.getFounderKey\(\)\)/,
    'Notebook edits must persist with the owner key or founder key');
  assert.match(notebookPage, /const linked=window\.__QNEXUS_CLOUD_NOTEBOOK_ID\|\|RepoSync\.getLinked\(localName\)/,
    'Saving a Projects notebook again must update its selected repository row instead of creating a duplicate');
  const repoReadMigration = fs.readFileSync('supabase/migrations/20261205103339_restore_repo_items_public_read_policy.sql', 'utf8');
  assert.match(repoReadMigration, /create policy repo_items_public_read[\s\S]*for select[\s\S]*to anon, authenticated[\s\S]*using \(true\)/i,
    'Published project and notebook rows must be readable under RLS by public catalogue clients');
  assert.match(projectsPage, /quolab-nexus-repo-sync\.js\?v='\+window\.NEXUS_MODULE_BUILD/,
    'Projects must load the updated repository sync using the shared build version');
  assert.match(notebookPage, /quolab-nexus-repo-sync\.js\?v='\+window\.NEXUS_MODULE_BUILD/,
    'Quantum Notebook must load the updated repository sync using the shared build version');
  assert.match(notebookPage, /quolab-nexus-noise\.js\?v='\+window\.NEXUS_MODULE_BUILD/,
    'Quantum Notebook must load the updated Noise Lab client using the shared build version');
  assert.match(architectPage, /quolab-nexus-noise\.js\?v='\+window\.NEXUS_MODULE_BUILD/,
    'Quantum Architect must load the updated Noise Lab client using the shared build version');
  assert.doesNotMatch(projectsPage + notebookPage, /20261203-offline-notebook-recovery-3/,
    'Stale repository-sync cache-busting tags must be removed');
  assert.match(noise, /r\.status === 404[\s\S]*Noise API route/,
    'A missing health route must fail fast with a clear HTTP 404');
  assert.match(noise, /await wake\(null, 15000\)/,
    'A sleeping/unreachable remote service must not block local fallback for a full minute');
  assert.match(noise, /status, cause: wakeError \|\| e/,
    'A failed bounded wake attempt must surface as an unavailable-service error');
  assert.match(noise, /local\.fallbackFrom = o\.engine/,
    'Remote noise execution must report when it falls back locally');

  const start = noise.indexOf('  const runAny = o => {');
  const end = noise.indexOf('\n  const engName', start);
  assert(start >= 0 && end > start, 'runAny fallback implementation must exist');
  const context = vm.createContext({
    BROWSER: 'qcol-browser',
    run: async () => { throw Object.assign(new Error('not found'), { status: 404 }); },
    simulateBrowser: async () => ({ ok: true, counts: { '0': 10 }, warnings: [] })
  });
  vm.runInContext(noise.slice(start, end) + '\nglobalThis.testRunAny = runAny;', context);
  const recovered = await context.testRunAny({ engine: 'mqt-yaqs', qasm: 'q', noise: {}, shots: 10 });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.fallbackFrom, 'mqt-yaqs');
  assert.match(recovered.warnings[0], /computed locally/i);

  context.run = async () => { throw Object.assign(new Error('service unavailable'), { status: 503 }); };
  const recovered503 = await context.testRunAny({ engine: 'mqt-yaqs', qasm: 'q', noise: {}, shots: 10 });
  assert.equal(recovered503.fallbackFrom, 'mqt-yaqs',
    'HTTP 5xx from the remote noise service must use the local simulator');

  context.run = async () => { throw Object.assign(new Error('service busy'), { status: 429 }); };
  const recovered429 = await context.testRunAny({ engine: 'mqt-yaqs', qasm: 'q', noise: {}, shots: 10 });
  assert.equal(recovered429.fallbackFrom, 'mqt-yaqs',
    'A busy remote noise service must use the local simulator');

  context.run = async () => { throw Object.assign(new Error('invalid noise'), { status: 422 }); };
  let validationError;
  try { await context.testRunAny({ engine: 'mqt-yaqs', qasm: 'q', noise: {}, shots: 10 }); }
  catch (error) { validationError = error; }
  assert.equal(validationError && validationError.status, 422,
    'Scientific validation errors must not be hidden by a local fallback');

  const sync = fs.readFileSync('quolab-nexus-repo-sync.js', 'utf8');
  assert.match(sync, /maxAttempts = 3/,
    'Notebook loading must use bounded retries instead of spinning forever');
  assert.match(sync, /attempts: 1/,
    'Notebook retries must not multiply with the generic GET retry loop');
  assert.match(sync, /notebook_load_failed/,
    'Notebook loading must return an actionable terminal error when no cache exists');
  assert.match(sync, /function hasCachedCatalogue\(\)[\s\S]*Array\.isArray\(JSON\.parse\(raw\)\)/,
    'Only a valid cached catalogue, including an empty one, may be used offline');
  assert.match(sync, /if \(hasCachedCatalogue\(\)\) return cached/,
    'A previously cached empty catalogue must survive a failed cloud refresh');
  assert.match(sync, /function getCached\(\)[\s\S]*Array\.isArray\(rows\)/,
    'Corrupt local project cache data must not break update or delete callbacks');
  assert.match(sync, /Projects catalogue response is not a valid list/,
    'Unexpected cloud catalogue payloads must not overwrite the last good cache');
  assert.match(sync, /confirmed cloud creation is visible immediately/,
    'The confirmed notebook creation cache path must remain explicit and covered');
  assert.match(sync, /cachedRows\.unshift\(\{[\s\S]*?id:id, kind:kind[\s\S]*?lsSet\(LS_CACHE, cachedRows\)/,
    'A newly published notebook must be inserted into the persistent project catalogue cache');
  assert.match(sync, /lsSet\('qcol_repo_content_' \+ String\(id\), \{[\s\S]*?content:item\.content/,
    'A new notebook must persist its full cell snapshot for offline reopening');
  assert.match(sync, /Render the last durable catalogue immediately/,
    'Project catalogue must render from durable cache before cloud refresh');
  assert.match(sync, /snapshot\.content = fields\.content/,
    'A successful notebook save must update the local durable snapshot');
  assert.match(sync, /lsSet\(LS_CACHE, getCached\(\)\.filter/,
    'A successful project delete must remove the stale cached row');

  console.log('PASS: public RLS read policy, noise 404 fail-fast, local fallback, cache-first project loading, and notebook cache persistence');
})().catch(error => { console.error(error); process.exitCode = 1; });
