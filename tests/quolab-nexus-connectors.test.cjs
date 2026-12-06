const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = p => fs.readFileSync(p, 'utf8');
const ui = read('quolab-nexus-connectors.html');
const core = read('quolab-nexus-connectors-core.js');
const protocol = read('quolab-nexus-core.js');
const index = read('index.html');
const tool = read('quolab-nexus-tool-connector.js');
const sql = read('quolab-nexus-connectors.sql');
const puzzle = read('quolab-nexus-quantum-puzzle.html');
const studio = read('quolab-nexus-app-studio.html');
const workflow = read('.github/workflows/validate-nexus-agent.yml');

assert.match(ui, /Nexus Connectors/);
assert.match(ui, /id="bAddAI"/);
assert.match(ui, /id="bAddExt"/);
assert.match(ui, /id="bAddLoc"/);
assert.match(ui, /API.*EXTERNAL API.*No interface or local code/s);
const aiPane = ui.slice(ui.indexOf('id="p-ai"'), ui.indexOf('id="p-ext"'));
const extPane = ui.slice(ui.indexOf('id="p-ext"'), ui.indexOf('id="p-loc"'));
assert.ok(aiPane && extPane, 'AI and external API forms must be independent panes');
assert.doesNotMatch(aiPane + extPane, /loc-ui|loc-web|pyCode|INTERFACE|LOCAL LOGIC/i);
assert.match(ui, /function startCreate\(kind\)/);
assert.match(ui, /startCreate\('ext'\)/);
assert.match(ui, /startCreate\('ai'\)/);
assert.match(ui, /NC\.Make\.loc/);
assert.doesNotMatch(ui, /TOOL ASSIGNMENTS|renderAssignments|id="assignments"/);
assert.doesNotMatch(ui, /function renderAssignments\(\)/);
assert.doesNotMatch(ui, /id="ext-tools"|ASSIGN TO TOOLS \(REQUIRED\)|syncExtToolChoices/);
assert.match(ui, /function toolPicker\(r\)/);
assert.match(ui, /function normalizeExclusiveState\(\)/);
assert.match(ui, /normalizeExclusiveState\(\);analyze\(\);render\(\)/);
assert.match(ui, /data-card-tool/);
assert.match(ui, /function setCardTool\(id,tool,enabled\).*NC\.Assignments\.bind/s);
assert.match(ui, /NC\.ai\.list\('chat'\)\.some/);
assert.match(ui, /AI API activated for QNexusAi/);
assert.match(ui, /keptAI/);
assert.match(ui, /let keptAI=false;[\s\S]*?if\(keptAI\)S\.patch\(r\.id,x=>\{x\.usage='off';\}\);else keptAI=true;/);
assert.match(core, /return kind === 'ai' \? records\.slice\(0, 1\) : records/);
assert.match(ui, /if\(tool!==\x27apps\x27\)records\.filter/);
assert.match(ui, /record\.kind==='ext'&&next!==\x27off\x27/);
assert.match(ui, /snapshot\.filter\(r=>r\.kind==='ext'&&r\.id!==id/);
assert.doesNotMatch(ui, /data-ext-create-tool|ext-create-tools/);
assert.match(ui, /data-kind="\x27\+esc\(r\.kind\)/);
assert.match(ui, /NC\.Assignments\.unbind/);
assert.match(ui, /if\(tool!==\x27apps\x27\)/);
assert.match(ui, /connected\?\[\x27once\x27,\x27always\x27\]:\[\x27once\x27,\x27always\x27,\x27off\x27\]/);
const aiCreatePane = ui.slice(ui.indexOf('id="p-ai"'), ui.indexOf('id="p-ext"'));
const extCreatePane = ui.slice(ui.indexOf('id="p-ext"'), ui.indexOf('id="p-loc"'));
assert.doesNotMatch(aiCreatePane + extCreatePane, /data-tools|data-tool=/);
assert.match(ui, /CONNECTED TOOLS · SELECT ON THIS CARD/);
assert.match(ui, /ext-via/);
assert.match(ui, /function normalizeExternalBaseUrl\(value\)/);
assert.match(ui, /Enter a complete service URL/);
assert.match(ui, /type="url" inputmode="url"/);
assert.match(ui, /normalizeExternalBaseUrl\(\$\('ext-url'\)\.value\)/);
assert.match(ui, /Use an HTTPS URL without embedded credentials/);
assert.match(ui, /SHARE/);
assert.match(ui, /PENDING/);
assert.doesNotMatch(ui, /Main assistant|Fast backup|Quantum hardware A|Example device reader|sk-example/i);
assert.match(core, /AES-GCM/);
assert.match(core, /indexedDB/);
assert.match(core, /generateKey\(\{ name: 'AES-GCM', length: 256 \}, false/);
assert.match(core, /BroadcastChannel/);
assert.match(core, /nexus_connectors_v1/);
assert.match(core, /Bridge\.proxy/);
assert.match(core, /list\(kind, tool, id\)/);
assert.match(core, /setActive\(id, active\)/);
assert.match(core, /open_lab:\{cpu:1,qpu:1,storage:1\}, notebook:\{cpu:1,qpu:1,storage:1\}/);
assert.match(core, /replaced\.forEach\(oldId/);
assert.match(core, /normalize\(\) \{/);
assert.match(core, /All enabled AI connectors failed/);
assert.match(core, /Promise\.any\(attempts\)/);
assert.match(core, /parallel:true/);
assert.match(core, /Request cancelled after another AI provider returned a response/);
assert.match(ui, /Only one AI API can be active for QNexusAi/i);
assert.match(ui, /Assign it to a tool later using the selector on its connector card/i);
assert.match(core, /mistral: \{ label: 'Mistral', url: 'https:\/\/api\.mistral\.ai\/v1\/chat\/completions'/);
assert.match(core, /openai: \{ label: 'OpenAI', url: 'https:\/\/api\.openai\.com\/v1\/chat\/completions'/);
assert.match(core, /openrouter: \{ label: 'OpenRouter', url: 'https:\/\/openrouter\.ai\/api\/v1\/chat\/completions'/);
assert.doesNotMatch(core, /huggingface:\s*\{\s*label:\s*'Hugging Face'/, 'Hugging Face CPU must not be registered as an AI provider');
assert.match(core, /isQcolMotor/);
assert.ok(core.includes("const requestedPath = String(path || '').trim();"));
assert.ok(core.includes("host === 'francilaffita1027-qcol-motor.hf.space'"));
assert.ok(core.includes("? '/health' : requestedPath"),
  'The QCOL Motor CPU health probe /qcol/health must be normalized to its actual /health route');
assert.match(core, /path: isQcolMotor \? 'health' : ''/);
assert.match(ui, /bHFCPUPreset/);
assert.match(ui, /https:\/\/francilaffita1027-qcol-motor\.hf\.space/);
assert.match(ui, /option value="classical"/);
assert.match(ui, /migrateQcolMotorCPUConnector/);
assert.match(ui, /r\.ext\.auth='bearer'/);
assert.doesNotMatch(ui, /Inference Providers|Hugging Face Hub Preset|whoami-v2/);
assert.match(ui, /option value="mistral"/);
assert.match(ui, /option value="openai"/);
assert.match(ui, /option value="openrouter"/);
assert.match(core, /All compatible external APIs failed/);
assert.match(core, /r\.status >= 200 && r\.status < 400/,
  'A connector test must not mark HTTP 404 as a healthy endpoint');
assert.match(core, /endpoint_not_found/,
  'Connector test must distinguish an unknown route from a reachable healthy endpoint');
assert.match(core, /isNoiseLabMisassigned[\s\S]*QCOL Noise Lab is a noise-simulation API, not the classical CPU execution motor/,
  'The Noise Lab service must not be mistaken for the CPU execution motor');
assert.match(core, /wrongService[\s\S]*QCOL Noise Lab is not a CPU motor/,
  'Notebook CPU diagnostics must identify the Noise Lab/CPU service mismatch');
assert.match(core, /x\.status === 404 \? ' at ' \+ x\.path[\s\S]*?verify the connector base URL and API route/,
  'CPU connector 404 diagnostics must identify the missing API path');
assert.match(core, /No connector was changed automatically/,
  'A failed external connector must not silently switch to Founder or another provider');
assert.match(core, /reservation\.commit\(\)/);
assert.match(core, /reservation\.release\(\)/);
assert.match(index, /function aiNexusRecs\(tool\)/);
assert.match(index, /async function aiComplete\(messages, options\)/);
assert.match(index, /const connectors = founderFallbackApprovedForCurrentTask \? \[\] : aiNexusRecs/);
assert.match(index, /window\.confirm\([\s\S]*?founderFallbackApprovedForCurrentTask = true/);
assert.match(index, /No provider switch was made; the selected connector remains active/);
assert.match(index, /founderFallbackApprovedForCurrentTask = false/);
assert.match(index, /a\.provider = 'gateway';[\s\S]*?a\.model = 'auto'/);
assert.match(index, /Use the selected external AI connector directly/);
assert.match(core, /nexus_submit_connector/);
assert.match(protocol, /function brokerWindow/);
assert.match(protocol, /NEXUS_API_REQUEST/);
assert.match(protocol, /NEXUS_AI_CHAT/);
assert.doesNotMatch(index, /hdr-sources|src-modal|renderSources|openSources|closeSources|setAISource|nexus_ai_source|nexus_ai_direct_approved/);
assert.match(index, /Policy\.pick\('ai', tool/);
assert.doesNotMatch(index, /aiDirectApproved/);
assert.match(index, /Founder AI configuration for this task/);
assert.match(index, /NXC\(\)\.ai\.chat/);
assert.match(index, /OPENQ_API_REGISTER/);
assert.match(index, /OPENQ_API_REQUEST/);
assert.match(index, /slotInput === 'engine' \? 'cpu'/);
assert.match(index, /slotInput === 'quantum' \? 'qpu'/);
assert.match(index, /const key = apiMod \+ '\.' \+ slot/);
assert.match(tool, /engineRequestInfo/);
assert.match(tool, /nexusConnector/);
assert.match(puzzle, /nexusSlot:\s*window\.__nexusSlot/);
assert.match(studio, /nexus-hardware-select/);
assert.match(sql, /create schema if not exists private/i);
assert.match(sql, /security invoker/i);
assert.match(sql, /security definer/i);
assert.match(sql, /set search_path = ''/);
assert.match(sql, /enable row level security/i);
assert.doesNotMatch(workflow, /quolab-nexus-library\.html/);

const shellBuild = read('index.html').match(/const NEXUS_BUILD = '([^']+)'/);
assert.ok(shellBuild, 'index.html must declare the active shell build');
const sharedBuild = shellBuild[1];
for (const page of [
  'index.html',
  'quolab-nexus-projects.html',
  'quolab-nexus-architect.html',
  'quolab-nexus-quantum-notebook.html',
  'quolab-nexus-connectors.html',
  'quolab-nexus-account.html',
  'quolab-nexus-founder.html',
  'quolab-nexus-help.html',
  'quolab-nexus-quantum-puzzle.html',
  'quolab-nexus-app-studio.html',
]) {
  const html = read(page);
  assert.ok(html.includes(sharedBuild), page + ' must use the unified shared runtime build');
  assert.doesNotMatch(html, /quolab-nexus-(?:core|connectors-core|tool-connector)\.js\?v=[^'"]*(?:gate-import-projects-cachefix|hf-hub-account|notebook-edit-route-fix)/,
    page + ' must not load a stale shared runtime generation');
}
assert.doesNotMatch(read('quolab-nexus-quantum-notebook.html'), /brokerfix=/,
  'Quantum Notebook must use the same tool connector asset version as other modules');

console.log('QuOLab Nexus connectors checks passed.');
