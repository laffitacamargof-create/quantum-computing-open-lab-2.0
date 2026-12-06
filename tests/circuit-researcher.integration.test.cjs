const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const files = {
  shell: read('index.html'),
  notebook: read('quolab-nexus-quantum-notebook.html'),
  openLab: read('quolab-nexus-architect.html'),
  researcher: read('quolab-nexus-circuit-researcher.html'),
  account: read('quolab-nexus-account.html'),
  appStudio: read('quolab-nexus-app-studio.html'),
  connectors: read('quolab-nexus-connectors.html'),
  founder: read('quolab-nexus-founder.html'),
  help: read('quolab-nexus-help.html'),
  projects: read('quolab-nexus-projects.html'),
  puzzle: read('quolab-nexus-quantum-puzzle.html')
};
const checks = [];
function check(name, fn) { try { fn(); checks.push({name,ok:true}); console.log('ok  ',name); } catch (e) { checks.push({name,ok:false}); console.error('FAIL',name,'-',e.message); process.exitCode=1; } }
function has(s, pattern, message) { if (!pattern.test(s)) throw new Error(message); }
check('Shell registers dedicated Researcher iframe route', () => {
  has(files.shell, /'circuit-researcher'\s*:\s*'quolab-nexus-circuit-researcher\.html'/, 'Missing MODULES route');
  has(files.shell, /id="screen-circuit-researcher"/, 'Missing screen container');
});
check('All active modules advertise the same build as the Nexus shell', () => {
  const build = files.shell.match(/const NEXUS_BUILD = '([^']+)'/)[1];
  for (const name of ['notebook','openLab','account','appStudio','connectors','founder','help','projects','puzzle']) {
    const match = files[name].match(/window\.NEXUS_MODULE_BUILD\s*=\s*'([^']+)'/);
    if (!match || match[1] !== build) throw new Error(name+' module build does not match shell build');
  }
});
check('Shell only accepts circuit research requests from registered editor iframes', () => {
  has(files.shell, /OPENQ_OPEN_CIRCUIT_RESEARCH[\s\S]{0,700}Object\.keys\(iframes\)\.find[\s\S]{0,350}contentWindow === e\.source/, 'Missing registered-iframe source validation or route handoff');
});
check('Notebook exposes Research action on visual circuit cells', () => {
  has(files.notebook, /function openCircuitResearch\(cellId\)/, 'Missing notebook adapter');
  has(files.notebook, /openCircuitResearch\('\$\{cell\.id\}'\)/, 'Missing cell Research action');
  has(files.notebook, /out\.c=\[q\];out\.t=\[q2\]/, 'Missing controlled-gate mapping');
});
check('Notebook preserves numeric RX/RY/RZ parameters', () => {
  has(files.notebook, /function parseResearchAngle\(value,env=\{\}\)/, 'Missing safe angle parser');
  has(files.notebook, /const angle=parseResearchAngle\(m\[2\],angleEnv\),target=Number\(m\[3\]\?\?m\[4\]\)/, 'Rotation target and angle are not parsed');
  has(files.notebook, /add\(m\[1\]\.toUpperCase\(\),target,undefined,undefined,\[angle===null\?0:angle\]\)/, 'Rotation angle not preserved');
});
check('Notebook imports RX/RY/RZ when the Qiskit circuit variable is not named qc',()=>{
 const start=files.notebook.indexOf('const NB_GATE_DEFS='),end=files.notebook.indexOf('function visualCircuitCode(',start);
 const parse=new Function(files.notebook.slice(start,end)+';return parseQiskitCircuitCode;')();
 const r=parse(`from qiskit import QuantumCircuit
import numpy as np
circuit = QuantumCircuit(1)
circuit.ry(np.pi/4, 0)`);
 if(r.circuitData.gates.length!==1||r.circuitData.gates[0].id!=='RY'||Math.abs(r.circuitData.gates[0].params[0]-Math.PI/4)>1e-10)throw new Error('Named circuit RY was not imported with its angle');
});
check('Open Lab to Notebook return adapter preserves gate parameters and matrices',()=>{
 const start=files.openLab.indexOf('function returnToNotebook'),end=files.openLab.indexOf('async function checkEngine',start);
 const body=files.openLab.slice(start,end);
 if(!/params:\s*g\.params\s*\?\?\s*g\.p/.test(body))throw new Error('Gate params/p omitted from Notebook return payload');
 if(!/matrix:\s*g\.matrix/.test(body))throw new Error('Custom unitary matrix omitted from Notebook return payload');
 if(!/parameterExpression:\s*g\.parameterExpression/.test(body))throw new Error('Symbolic parameter metadata omitted from Notebook return payload');
});
check('Notebook keeps symbolic RX/RY/RZ gates importable with an explicit unresolved-parameter warning',()=>{
 const start=files.notebook.indexOf('const NB_GATE_DEFS='),end=files.notebook.indexOf('function visualCircuitCode(',start);
 const parser=new Function(files.notebook.slice(start,end)+';return parseQiskitCircuitCode;')();
 const source=`from qiskit import QuantumCircuit
from qiskit.circuit import Parameter
theta = Parameter('theta')
qc = QuantumCircuit(1)
qc.ry(theta, 0)`;
 const r=parser(source),g=r.circuitData.gates[0];
 if(!g||g.id!=='RY'||g.params[0]!==0||g.parameterResolved!==false||g.parameterExpression!=='theta')throw new Error('Symbolic RY was dropped or not marked unresolved');
 if(!r.warnings.some(w=>w.includes('symbolic/unresolved')))throw new Error('Missing unresolved-parameter warning');
});
check('Notebook receives Researcher snapshots and saves them on the originating cell', () => {
  has(files.notebook, /d\.type === 'OPENQ_RESEARCH_RETURN'[\s\S]{0,900}cell\.researchSnapshot\s*=\s*JSON\.parse\(JSON\.stringify\(d\.snapshot\)\)/, 'Missing research-return receiver or cell snapshot persistence');
  has(files.notebook, /cell\.researchSnapshot[\s\S]{0,180}saveCurrentNb\(false\)/, 'Research result is not saved with the notebook');
});
check('Notebook sends both original source and structured circuit fallback to Researcher', () => {
  has(files.notebook, /const gates=data\.gates\.flatMap\(g=>/, 'Structured gates are discarded when source code is present');
  has(files.notebook, /sourceCode:sourceCode\|\|null,importWarnings:warnings\.slice\(\),circuit:\{n,init:Array\(n\)\.fill\('0'\),gates\}/, 'Research handoff lacks source and structured circuit');
});
check('Notebook forwards unresolved parameter diagnostics to Researcher',()=>{
 if(!/importWarnings:warnings\.slice\(\)/.test(files.notebook))throw new Error('Notebook does not send import warnings');
 if(!/e\.data\.importWarnings\)\)APP\.sim\.warnings\.push/.test(files.researcher))throw new Error('Researcher does not display Notebook import warnings');
});
check('Shell converts the Researcher snapshot into a visual-editor circuit and returns it to the exact source tool',()=>{
  has(files.shell,/const researcherCircuit = snapshot\.circuit[\s\S]{0,500}const circuitData = researcherCircuit \? \{/,'Shell does not reconstruct visual circuit data from the Researcher snapshot');
  has(files.shell,/target\.contentWindow\.postMessage\(\{ type:'OPENQ_RESEARCH_RETURN', snapshot:record, circuitData, cellId:ctx\.cellId, source:ctx\.screen \}/,'Shell return message omits reconstructed circuit or origin');
});
check('Notebook restores the returned Researcher circuit into its original visual cell',()=>{
  has(files.notebook,/cell\.researchSnapshot = JSON\.parse\(JSON\.stringify\(d\.snapshot\)\)[\s\S]{0,300}cell\.circuitData = JSON\.parse\(JSON\.stringify\(d\.circuitData\)\)/,'Notebook stores the research snapshot but drops the visual circuit');
});
check('Open Lab restores the returned Researcher circuit and preserves the Notebook return control',()=>{
  has(files.openLab,/returnTo:'architect',sourceCode:document\.getElementById\('code-ta'\)\?\.value/,'Open Lab does not register its own return target when launching Researcher');
  has(files.openLab,/if\(d\.circuitData&&Array\.isArray\(d\.circuitData\.gates\)\)[\s\S]{0,500}renderCircuit\(\);updateCircuitInfo\(\);updateCodeFromCircuit\(\)/,'Open Lab does not hydrate the returned Researcher circuit');
});
check('Notebook to Open Lab edit session exposes Save and Return',()=>{
  has(files.openLab,/if\(d\.type === 'QCOL_OPEN_ARCHITECT_EDIT'\)[\s\S]{0,500}btnBack\.style\.display=''/,'Open Lab does not show Save and Return when Notebook opens a visual cell');
  has(files.openLab,/type:\s*'OPENQ_CIRCUIT_RETURN'[\s\S]{0,250}circuitData:\s*circuitData/,'Open Lab return does not include the edited structured circuit');
});
check('Researcher simulator executes RX/RY/RZ imported from Notebook',()=>{
 const start=files.researcher.indexOf('/*CORE-START*/'),end=files.researcher.indexOf('/*CORE-END*/')+'/*CORE-END*/'.length;
 const sim=new Function(files.researcher.slice(start,end)+';return buildSim;')();
 const gates=[['RX',Math.PI/4],['RY',-Math.PI/3],['RZ',Math.PI/5]].map(([g,p])=>({g,t:[0],p:[p]}));
 const result=sim({n:1,init:['0'],gates});
 if(result.layers.length!==3||!Number.isFinite(result.states[3].re[0])||!Number.isFinite(result.states[3].im[0]))throw new Error('RX/RY/RZ simulation produced invalid state');
});
check('Researcher falls back to structured gates when safe source parsing rejects a construct', () => {
  has(files.researcher, /sourceError\s*=\s*String\(err[\s\S]{0,900}e\.data\.circuit\.gates\.length/, 'Missing structured circuit fallback');
  has(files.researcher, /sourceFallback:\!\!sourceError/, 'Load acknowledgement does not report source fallback');
});
check('Return & Save is available only for a host-launched session and preserves the origin cell ID', () => {
  has(files.researcher, /RESEARCH_SESSION\s*=\s*\{ source: opts\.source[\s\S]{0,250}opts\.cellId/, 'Research session origin is not retained');
  has(files.researcher, /btn-return-save'\)\.style\.display\s*=\s*RESEARCH_SESSION\.returnTo\s*\?\s*''\s*:\s*'none'/, 'Return button visibility is not bound to caller context');
  has(files.researcher, /type: 'QUOLAB_RESEARCH_RETURN_SAVE'[\s\S]{0,250}cellId: RESEARCH_SESSION\.cellId/, 'Return payload omits originating cell ID');
});
check('Both editors expand theoretical gates into primitive researcher operations', () => {
  has(files.notebook, /function expandResearchTheoretical\(g\)/, 'Notebook theoretical-gate adapter missing');
  has(files.openLab, /function expandResearchTheoretical\(g\)/, 'Open Lab theoretical-gate adapter missing');
  has(files.notebook, /TGN\.flatten\(ver,/, 'Notebook does not flatten theoretical gate definitions');
  has(files.openLab, /TGL\.flatten\(ver,/, 'Open Lab does not flatten theoretical gate definitions');
});
check('Quantum Open Lab exposes Research action and circuit adapter', () => {
  has(files.openLab, /id="btn-circuit-research"/, 'Missing toolbar action');
  has(files.openLab, /function openCircuitResearcher\(\)/, 'Missing Open Lab adapter');
  has(files.openLab, /OPENQ_OPEN_CIRCUIT_RESEARCH/, 'Missing shell handoff');
});
check('Researcher confirms the shell build handshake and avoids forced cache reloads', () => {
  has(files.researcher, /NEXUS_MODULE_BUILD/, 'Missing shell build handshake');
  has(files.researcher, /URLSearchParams\(location\.search\)/, 'Missing shell build query parsing');
});
check('Researcher accepts only same-origin host circuit messages and replies with load status', () => {
  has(files.researcher, /e\.origin !== location\.origin/, 'Missing same-origin check');
  has(files.researcher, /QUOLAB_RESEARCH_CIRCUIT/, 'Missing circuit receiver');
  has(files.researcher, /QUOLAB_RESEARCH_LOADED/, 'Missing load acknowledgement');
});
check('Researcher auto-detects and safely imports Qiskit, Cirq, PennyLane and Braket snippets', () => {
  const start=files.researcher.indexOf('/*CODE-IMPORT-START*/');
  const end=files.researcher.indexOf('/*CODE-IMPORT-END*/')+'/*CODE-IMPORT-END*/'.length;
  if(start<0||end<0) throw new Error('Missing safe framework parser');
  const parser=files.researcher.slice(start,end);
  const parse=vm.runInNewContext(parser+'; parseFrameworkCode');
  const cases=[
    ['Qiskit','from qiskit import QuantumCircuit\nqc = QuantumCircuit(2, 2)\nqc.h(0)\nqc.cx(0, 1)\nqc.cp(pi/4, 0, 1)','CP'],
    ['Cirq','import cirq\nq0, q1 = cirq.LineQubit.range(2)\ncircuit = cirq.Circuit(cirq.H(q0), cirq.CNOT(q0, q1))','CX'],
    ['PennyLane','import pennylane as qml\ndev = qml.device("default.qubit", wires=2)\n@qml.qnode(dev)\ndef circuit():\n qml.Hadamard(wires=0)\n qml.CNOT(wires=[0,1])\n return qml.state()','CX'],
    ['Amazon Braket','from braket.circuits import Circuit\ncircuit = Circuit()\ncircuit.h(0)\ncircuit.cnot(0,1)','CX']
  ];
  for(const [framework,source,gate] of cases){const r=parse(source);if(r.framework!==framework||r.n!==2||!r.gates.some(g=>g.g===gate))throw new Error(framework+' import failed');}
  let rejected=false;try{parse('from qiskit import QuantumCircuit\nqc = QuantumCircuit(2)\nos.system("whoami")');}catch(e){rejected=/Unsupported/.test(e.message);}
  if(!rejected)throw new Error('Arbitrary statements were not rejected');
});
check('Researcher imports parameterized Qiskit functions, arbitrary matrices and QFT',()=>{
  const start=files.researcher.indexOf('/*CODE-IMPORT-START*/'),end=files.researcher.indexOf('/*CODE-IMPORT-END*/')+'/*CODE-IMPORT-END*/'.length;
  const parse=new Function(files.researcher.slice(start,end)+';return parseFrameworkCode;')();
  const src=`import numpy as np
from qiskit import QuantumCircuit
t = 1.0
def circuito(eps, t, tau):
 Om = np.hypot(eps, 2*t)
 theta = np.arctan2(2*t, eps)
 qc = QuantumCircuit(1)
 qc.ry(-theta, 0)
 qc.rz(Om*tau, 0)
 qc.ry(theta, 0)
 return qc
qc = circuito(0.0, t, np.pi/(2*t))`;
  const r=parse(src);if(r.n!==1||r.gates.length!==3||Math.abs(r.gates[1].p[0]-Math.PI)>1e-10)throw new Error('Parameterized double-dot Qiskit snippet was not interpreted correctly');
  const matrix=parse(`from qiskit import QuantumCircuit
qc = QuantumCircuit(1)
qc.unitary([[0,1],[1,0]], [0])`);
  if(!matrix.gates[0].matrix||matrix.gates[0].matrix.length!==2)throw new Error('Qiskit arbitrary matrix import failed');
  const qft=parse(`from qiskit import QuantumCircuit
from qiskit.circuit.library import QFT
qc = QuantumCircuit(2)
qc.append(QFT(2), range(2))`);
  if(qft.gates[0].g!=='QFT'||qft.gates[0].t.length!==2)throw new Error('QFT import failed');
  const matrixCases=[
    ['Cirq',`import cirq
q0=cirq.LineQubit(0)
circuit=cirq.Circuit(cirq.MatrixGate([[0,1],[1,0]]).on(q0))`],
    ['PennyLane',`import pennylane as qml
dev=qml.device("default.qubit",wires=1)
@qml.qnode(dev)
def circuit():
 qml.QubitUnitary([[0,1],[1,0]],wires=[0])
 return qml.state()`],
    ['Amazon Braket',`from braket.circuits import Circuit
circuit=Circuit()
circuit.unitary([[0,1],[1,0]],[0])`]
  ];
  for(const [framework,code] of matrixCases){const imported=parse(code);if(imported.framework!==framework||!imported.gates[0].matrix)throw new Error(framework+' arbitrary matrix import failed');}
});
check('All inline scripts parse without syntax errors', () => {
  for (const [name, html] of Object.entries(files)) {
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    for (let i=0;i<scripts.length;i++) {
      if (/\btype=["']importmap["']/i.test(scripts[i][0])) continue;
      const source=scripts[i][1].trim();
      if (source) new vm.Script(source,{filename:name+' inline script '+(i+1)});
    }
  }
});

check('Notebook parses symbolic RX/RY/RZ angles without executing source code',()=>{
 const start=files.notebook.indexOf('const NB_GATE_DEFS='),end=files.notebook.indexOf('function visualCircuitCode(',start);
 if(start<0||end<0)throw new Error('Notebook circuit parser block missing');
 const parser=new Function(files.notebook.slice(start,end)+';return parseQiskitCircuitCode;')();
 const source=`from qiskit import QuantumCircuit
import numpy as np
theta = np.pi/3
phi = 2*np.pi/5
qc = QuantumCircuit(1)
qc.rx(np.pi/4, 0)
qc.ry(-theta, 0)
qc.rz(phi/2, 0)`;
 const r=parser(source),g=r.circuitData.gates;
 if(g.length!==3)throw new Error('Expected three imported rotations, got '+g.length);
 const expected=[Math.PI/4,-Math.PI/3,Math.PI/5];
 for(let i=0;i<3;i++)if(g[i].id!==['RX','RY','RZ'][i]||Math.abs(g[i].params[0]-expected[i])>1e-10)throw new Error('Incorrect '+['RX','RY','RZ'][i]+' angle');
 if(r.warnings.length)throw new Error('Unexpected parser warnings: '+r.warnings.join('; '));
});

check('Notebook structured Qiskit import retains RX/RY/RZ parameters',()=>{
 const nb=files.notebook;
 if(!nb.includes("'p': []")||!nb.includes("[float(__x) for __x in __op.params]"))throw new Error('Qiskit probe drops operation parameters');
 if(!nb.includes("Array.isArray(d._struct.ops) && d._struct.ops.length"))throw new Error('Notebook ignores structured output unless composite gates exist');
 const start=nb.indexOf('function nexusStructToData('),end=nb.indexOf('async function runCell(',start);
 if(start<0||end<0)throw new Error('Structured conversion function missing');
 const map={rx:'RX',ry:'RY',rz:'RZ',cry:'CRY'},colors={RX:'#0077c2',RY:'#005f6a',RZ:'#5e35b1'};
 const convert=new Function('_QOP_MAP','_QOP_CLR','tgNbFromOp','nexusBlockLabel',nb.slice(start,end)+';return nexusStructToData;')(map,colors,()=>null,o=>({label:String(o.n),sub:'',tip:''}));
 const data=convert({nq:1,ops:[
  {n:'rx',q:[0],p:[Math.PI/4]},
  {n:'ry',q:[0],p:[-Math.PI/3]},
  {n:'rz',q:[0],p:[Math.PI/5]},
  {n:'cry',q:[1,0],p:[Math.PI/7]}
 ]});
 const expected=['RX','RY','RZ'],angles=[Math.PI/4,-Math.PI/3,Math.PI/5];
 for(let i=0;i<3;i++)if(data.gates[i].id!==expected[i]||Math.abs(data.gates[i].params[0]-angles[i])>1e-10)throw new Error(expected[i]+' structured parameter was lost');
 const controlled=data.gates[3];
 if(controlled.id!=='CRY'||controlled.controls[0]!==1||controlled.targets[0]!==0||Math.abs(controlled.params[0]-Math.PI/7)>1e-10)throw new Error('Controlled rotation lost control/target order or angle');
});
check('Notebook requests safe decomposition of custom Qiskit gates',()=>{
 const probe=files.notebook.slice(files.notebook.indexOf('const QCOL_PROBE_PY = ['),files.notebook.indexOf('].join',files.notebook.indexOf('const QCOL_PROBE_PY = [')));
 for(const gate of ['ry','rx','rz','u','cx','ccx'])if(!probe.includes("'"+gate+"'"))throw new Error('Decomposition basis missing '+gate);
 if(!probe.includes('__qtranspile(__qc'))throw new Error('No Qiskit transpilation fallback for custom gates');
});

check('Quantum Open Lab preserves rotation parameters when converting Qiskit operations',()=>{
 const arch=files.openLab;
 if(!arch.includes("__d['p'] = [float(__x) for __x in __op.params]"))throw new Error('Server probe does not export gate parameters');
 if(!arch.includes("p: g[2] || []"))throw new Error('Pyodide conversion drops operation parameters');
 const start=arch.indexOf('function nexusOpsToGates('),end=arch.indexOf('function nexusApplyStruct(',start);
 if(start<0||end<0)throw new Error('Open Lab operation converter missing');
 const map={ry:'RY',rx:'RX',rz:'RZ',cry:'CRY'};
 const convert=new Function('MAX_GATES','nextId','findGateDef','mapOpStrict','_BLOCK_DEF','_blockText','tgFromOp',arch.slice(start,end)+';return nexusOpsToGates;')(3000,1, id=>({id}),name=>map[name]||null,{id:'BLK'},()=>({label:'custom',sub:'',tip:''}),()=>null);
 const gates=convert([
  {n:'ry',d:'ry',q:[0],p:[-Math.PI/3]},
  {n:'cry',d:'cry',q:[1,0],p:[Math.PI/7]}
 ]);
 if(gates.length!==2||gates[0].id!=='RY'||Math.abs(gates[0].params[0]+Math.PI/3)>1e-10)throw new Error('RY parameter lost in Open Lab converter');
 if(gates[1].id!=='CRY'||gates[1].controls[0]!==1||gates[1].targets[0]!==0||Math.abs(gates[1].params[0]-Math.PI/7)>1e-10)throw new Error('Controlled rotation lost wire order or angle');
});

check('Notebook keeps full decomposed circuit when source parsing is partial',()=>{
 const nb=files.notebook;
 if(!nb.includes("if(!hasStructured||(!parsed.warnings.length&&parsed.circuitData.gates.length>=data.gates.length))data=parsed.circuitData;"))throw new Error('Partial source parsing can overwrite the full structured circuit');
});
console.log(checks.filter(x=>x.ok).length+' integration checks passed');
if (checks.some(x=>!x.ok)) process.exitCode=1;
