const fs=require('fs'), assert=require('assert');
const html=fs.readFileSync(require('path').join(__dirname,'quolab-nexus-circuit-researcher.html'),'utf8');
const core=html.split('/*CORE-START*/')[1].split('/*CORE-END*/')[0];
const api=new Function(core+';return {buildSim,applyGate,opMatrix,initState,analyze,normalizeGate,parseCircuit,newState,schedule};')();
const {buildSim,opMatrix,parseCircuit,applyGate,initState,analyze}=api;
const near=(a,b,t=1e-9)=>Math.abs(a-b)<t, amp=(s,i)=>[s.re[i],s.im[i]];
let pass=0; const T=(n,f)=>{try{f();pass++;console.log('ok  ',n)}catch(e){console.log('FAIL',n,'-',e.message);process.exitCode=1}};

T('H|0> = |+>, Bloch (1,0,0), pure',()=>{const s=buildSim({n:1,gates:[{g:'H',t:[0]}]});const q=s.an[1].qubits[0];
  assert(near(q.x,1)&&near(q.y,0)&&near(q.z,0)&&near(q.purity,1));assert(near(s.states[1].re[0],Math.SQRT1_2))});
T('Bell state amplitudes and entanglement',()=>{const s=buildSim({n:2,gates:[{g:'H',t:[0]},{g:'CX',c:[0],t:[1]}]});
  assert.equal(s.layers.length,2);const st=s.states[2];assert(near(st.re[0],Math.SQRT1_2)&&near(st.re[3],Math.SQRT1_2)&&near(st.re[1],0)&&near(st.re[2],0));
  const a=s.an[2];assert(a.entangled&&!a.product);a.qubits.forEach(q=>{assert(near(q.r,0));assert(near(q.purity,.5));assert(near(q.entropy,1))});
  assert(!s.an[1].entangled&&s.an[1].product)});
T('CNOT ordering: control q1, target q0 (q0 is leftmost bit)',()=>{const s=buildSim({n:2,init:['0','1'],gates:[{g:'CX',c:[1],t:[0]}]});
  assert(near(s.states[1].re[3],1)); /* |01> -> |11> */});
T('CNOT control q0 on |10> gives |11>',()=>{const s=buildSim({n:2,init:['1','0'],gates:[{g:'CX',c:[0],t:[1]}]});assert(near(s.states[1].re[3],1))});
T('GHZ 3 qubits',()=>{const s=buildSim({n:3,gates:[{g:'H',t:[0]},{g:'CX',c:[0],t:[1]},{g:'CX',c:[1],t:[2]}]});const st=s.states[3];
  assert(near(st.re[0],Math.SQRT1_2)&&near(st.re[7],Math.SQRT1_2));s.an[3].qubits.forEach(q=>assert(near(q.r,0)))});
T('Toffoli flips only |11x>',()=>{const s=buildSim({n:3,init:['1','1','0'],gates:[{g:'CCX',c:[0,1],t:[2]}]});assert(near(s.states[1].re[7],1));
  const s2=buildSim({n:3,init:['1','0','0'],gates:[{g:'CCX',c:[0,1],t:[2]}]});assert(near(s2.states[1].re[4],1))});
T('SWAP exchanges qubits',()=>{const s=buildSim({n:2,init:['1','0'],gates:[{g:'SWAP',t:[0,1]}]});assert(near(s.states[1].re[1],1))});
T('Controlled-SWAP',()=>{const s=buildSim({n:3,init:['1','1','0'],gates:[{g:'CSWAP',c:[0],t:[1,2]}]});assert(near(s.states[1].re[5],1))});
T('Rotations: RY(pi/2)|0> -> +X ; RX(pi)|0> -> -Z ; RZ keeps Z',()=>{
  let q=buildSim({n:1,gates:[{g:'RY',t:[0],p:[Math.PI/2]}]}).an[1].qubits[0];assert(near(q.x,1)&&near(q.z,0));
  q=buildSim({n:1,gates:[{g:'RX',t:[0],p:[Math.PI]}]}).an[1].qubits[0];assert(near(q.z,-1));
  q=buildSim({n:1,gates:[{g:'RZ',t:[0],p:[1.3]}]}).an[1].qubits[0];assert(near(q.z,1))});
T('S|+> = |+i> (y=+1), T phase',()=>{const q=buildSim({n:1,gates:[{g:'H',t:[0]},{g:'S',t:[0]}]}).an[2].qubits[0];assert(near(q.y,1)&&near(q.x,0));
  const t=buildSim({n:1,gates:[{g:'H',t:[0]},{g:'T',t:[0]}]}).an[2].qubits[0];assert(near(t.x,Math.SQRT1_2)&&near(t.y,Math.SQRT1_2))});
T('Init states + , - , i',()=>{const s=buildSim({n:3,init:['+','-','i'],gates:[]});const q=s.an[0].qubits;assert(near(q[0].x,1)&&near(q[1].x,-1)&&near(q[2].y,1))});
T('Layer scheduling: sync layers across wires',()=>{const s=buildSim({n:3,gates:[{g:'H',t:[0]},{g:'X',t:[1]},{g:'H',t:[2]},{g:'RZ',t:[0],p:[1]},{g:'H',t:[1]},{g:'Z',t:[2]},{g:'CX',c:[0],t:[2]}]});
  assert.equal(s.layers.length,3);assert.equal(s.layers[0].length,3);assert.equal(s.layers[2].length,1)});
T('CX 0->2 spanning q1 blocks q1 in same layer (no overlap)',()=>{const s=buildSim({n:3,gates:[{g:'CX',c:[0],t:[2]},{g:'X',t:[1]}]});assert.equal(s.layers.length,2)});
T('Layer operator = sequential application (random circuits, norm preserved)',()=>{
  const names=['H','X','Y','Z','S','T','SX'];let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  for(let trial=0;trial<40;trial++){const n=1+Math.floor(rnd()*4),gates=[];for(let i=0;i<14;i++){const r=rnd();
    if(n>1&&r<.3){const a=Math.floor(rnd()*n);let b=Math.floor(rnd()*n);if(b===a)b=(a+1)%n;gates.push({g:rnd()<.5?'CX':'CZ',c:[a],t:[b]})}
    else if(r<.45)gates.push({g:'RY',t:[Math.floor(rnd()*n)],p:[rnd()*6]});else gates.push({g:names[Math.floor(rnd()*names.length)],t:[Math.floor(rnd()*n)]})}
    const s=buildSim({n,gates});
    s.states.forEach(st=>{let nn=0;for(let i=0;i<st.re.length;i++)nn+=st.re[i]**2+st.im[i]**2;assert(near(nn,1,1e-9),'norm')});
    if(n<=3)s.layers.forEach((layer,k)=>{const U=opMatrix(layer,n),p=s.states[k],N=1<<n;
      for(let r=0;r<N;r++){let re=0,im=0;for(let c=0;c<N;c++){re+=U[r][c][0]*p.re[c]-U[r][c][1]*p.im[c];im+=U[r][c][0]*p.im[c]+U[r][c][1]*p.re[c]}
        assert(near(re,s.states[k+1].re[r],1e-9)&&near(im,s.states[k+1].im[r],1e-9),'U*psi mismatch')}});
    s.an.forEach(a=>a.qubits.forEach(q=>assert(q.r<=1+1e-9&&q.purity<=1+1e-9&&q.purity>=.5-1e-9)))}});
T('Local CNOT matrix is the standard 4x4',()=>{const g=api.normalizeGate({g:'CX',c:[0],t:[1]},2);const U=opMatrix([{...g,c:[0],t:[1]}],2);
  const exp=[[1,0,0,0],[0,1,0,0],[0,0,0,1],[0,0,1,0]];for(let i=0;i<4;i++)for(let j=0;j<4;j++)assert(near(U[i][j][0],exp[i][j])&&near(U[i][j][1],0))});
T('Errors: bad gate, out of range, duplicate qubit, >8 qubits, missing param',()=>{
  for(const c of [{n:1,gates:[{g:'FOO',t:[0]}]},{n:1,gates:[{g:'X',t:[3]}]},{n:2,gates:[{g:'CX',c:[0],t:[0]}]},{n:9,gates:[]},{n:1,gates:[{g:'RX',t:[0]}]}])
    assert.throws(()=>buildSim(c))});
T('MEASURE ignored with warning; array form accepted; aliases CNOT/q list',()=>{const s=buildSim([{g:'H',q:[0]},{g:'CNOT',q:[0,1]},{g:'MEASURE',t:[0]}]);
  assert.equal(s.n,2);assert(s.warnings.length===1);assert(near(s.states[2].re[3],Math.SQRT1_2))});
T('Explicit layers respected when valid',()=>{const s=buildSim({n:2,gates:[{g:'H',t:[0],layer:1},{g:'X',t:[1],layer:1},{g:'CX',c:[0],t:[1],layer:2}]});assert.equal(s.layers.length,2);assert.equal(s.layers[0].length,2)});
T('Arbitrary 1-qubit unitary matrix is applied and remains normalized',()=>{const H=[[Math.SQRT1_2,Math.SQRT1_2],[Math.SQRT1_2,-Math.SQRT1_2]];const s=buildSim({n:1,gates:[{g:'UNITARY',t:[0],matrix:H}]});const q=s.an[1].qubits[0];assert(near(q.x,1)&&near(q.z,0));assert(near(s.states[1].re[0]**2+s.states[1].re[1]**2,1));});
T('Two-qubit QFT produces equal amplitudes and preserves norm',()=>{const s=buildSim({n:2,gates:[{g:'QFT',t:[0,1]}]});const p=s.an[1].probs;assert(p.every(v=>near(v,.25)));assert(near(p.reduce((a,b)=>a+b,0),1));});
T('Rejects non-unitary custom matrix',()=>{assert.throws(()=>buildSim({n:1,gates:[{g:'UNITARY',t:[0],matrix:[[1,1],[0,1]]}]}),/not unitary/);});

const importer=html.slice(html.indexOf('function parseFrameworkCode'),html.indexOf('/*CODE-IMPORT-END*/'));
const parseFrameworkCode=new Function(importer+';return parseFrameworkCode;')();
const rzSource="from qiskit import QuantumCircuit\nqc=QuantumCircuit(1)\nqc.rz(1.2,0)";
T('Framework importer recognizes Qiskit RZ rotation',()=>{
  const r=parseFrameworkCode(rzSource);assert.equal(r.gates.length,1);assert.equal(r.gates[0].g,'RZ');assert(near(r.gates[0].p[0],1.2));
});
const parameterizedSource="from qiskit import QuantumCircuit\nimport numpy as np\nt=1.0\ndef circuito(eps,t,tau):\n Om=np.hypot(eps,2*t)\n theta=np.arctan2(2*t,eps)\n qc=QuantumCircuit(1)\n qc.ry(-theta,0)\n qc.rz(Om*tau,0)\n qc.ry(theta,0)\n return qc\nqc=circuito(0.0,t,np.pi/(2*t))";
T('Framework importer expands parameterized Qiskit functions containing RZ',()=>{
  const r=parseFrameworkCode(parameterizedSource);assert.equal(r.gates.length,3);assert.equal(r.gates[1].g,'RZ');assert(near(r.gates[1].p[0],Math.PI));
});
const matrixSource="from qiskit import QuantumCircuit\nimport numpy as np\nqc=QuantumCircuit(1)\nqc.unitary(np.array([[0,1],[1,0]], dtype=complex),[0])";
const docstringSource="from qiskit import QuantumCircuit\ndef make_gate(theta):\n    \"\"\"A parameterized circuit helper.\"\"\"\n    qc=QuantumCircuit(1)\n    qc.rz(theta,0)\n    return qc\nqc=make_gate(0.75)";
T('Framework importer ignores Python docstrings while preserving RZ',()=>{
  const r=parseFrameworkCode(docstringSource);assert.equal(r.gates[0].g,'RZ');assert(near(r.gates[0].p[0],0.75));
});
T('Framework importer accepts NumPy custom unitary matrices',()=>{
  const r=parseFrameworkCode(matrixSource);assert.equal(r.gates[0].g,'UNITARY');assert.deepEqual(r.gates[0].matrix,[[0,1],[1,0]]);
});
const qftSource="from qiskit import QuantumCircuit\nfrom qiskit.circuit.library import QFT\nqc=QuantumCircuit(2)\nqc.append(QFT(2),[0,1])";
T('Framework importer recognizes Qiskit QFT append',()=>{
  const r=parseFrameworkCode(qftSource);assert.equal(r.gates[0].g,'QFT');assert.equal(r.gates[0].t.length,2);
});

console.log(pass+' passed');
