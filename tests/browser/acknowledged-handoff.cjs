'use strict';
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const PORT=Number(process.argv[2]||4672),TMP=fs.mkdtempSync(path.join(os.tmpdir(),'quolab-handoff-')),BASE='http://127.0.0.1:'+PORT+'/';
fs.cpSync(process.cwd(),TMP,{recursive:true,filter:p=>!/(^|[\\/])(node_modules|\.git|ci-results|\.tmp)([\\/]|$)/.test(p)});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1'],{stdio:'ignore',cwd:TMP});
 await sleep(700);
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 let pass=0,total=0;
 const check=(label,ok)=>{total++;if(ok)pass++;console.log((ok?'OK    ':'FALLA ')+label);};
 for(const profile of [{name:'PC',viewport:{width:1440,height:900},mobile:false},{name:'Movil',viewport:{width:390,height:844},mobile:true}]){
  const ctx=await browser.newContext({viewport:profile.viewport,isMobile:profile.mobile,hasTouch:profile.mobile});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/cdn\.jsdelivr\.net.*markdown-it/,r=>r.fulfill({contentType:'text/javascript',body:'window.markdownit=function(){return {render:s=>s,renderInline:s=>s,use(){return this},set(){return this}}}'}));
  await page.route(/cdn\.jsdelivr\.net.*highlight\.min\.js/,r=>r.fulfill({contentType:'text/javascript',body:'window.hljs={highlightElement(){},highlight:c=>({value:c}),getLanguage(){return null},highlightAuto:c=>({value:c})}'}));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  await page.addInitScript(()=>{try{localStorage.setItem('openq_cur_user',JSON.stringify({name:'QA Sandbox',username:'qa_sandbox',role:'admin',canUpload:true}))}catch(_){}});
  await page.goto(BASE+'index.html',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(1200);
  const notebookCard=page.locator('#menu-grid .menu-card').filter({hasText:'QUANTUM NOTEBOOK'}).first();
  await notebookCard.click();
  await page.waitForTimeout(1100);
  const nb=page.frames().find(f=>f.url().includes('quolab-nexus-quantum-notebook.html'));
  check(profile.name+' abre Quantum Notebook',!!nb);
  if(!nb){await ctx.close();continue;}
  await nb.evaluate(()=>{
   cells.push({id:'handoff-ack-test',type:'circuit',hiddenCode:'',circuitData:{qubits:1,gates:[]},output:'',exec_count:null,errorLine:null});
   window.parent.postMessage({type:'OPENQ_OPEN_ARCHITECT_EDIT',cellId:'handoff-ack-test',code:'qc = QuantumCircuit(1)\\nqc.ry(0.7853981633974483, 0)',circuitData:{qubits:1,gates:[{id:'RY',q:0,uid:1,params:[0.7853981633974483],def:{sym:'RY',bg:'#1a5fb4',code:'qc.ry(0.7853981633974483, {q})'}}]}},'*');
  });
  await page.waitForTimeout(1600);
  const openlab=page.frames().find(f=>f.url().includes('quolab-nexus-architect.html'));
  check(profile.name+' abre Quantum Open Lab desde Notebook',!!openlab);
  let visible=false;
  if(openlab){
   await openlab.waitForFunction(()=>{const b=document.getElementById('btn-back-nb');return !!b&&getComputedStyle(b).display!=='none';},{timeout:6000}).catch(()=>{});
   visible=await openlab.evaluate(()=>{const b=document.getElementById('btn-back-nb');return !!b&&getComputedStyle(b).display!=='none';});
  }
  check(profile.name+' muestra Save and Return al entrar desde Notebook',visible);
  if(visible){
   await openlab.evaluate(()=>document.getElementById('btn-back-nb').click());
   await page.waitForTimeout(1400);
   const restored=await nb.evaluate(()=>{const c=cells.find(x=>x.id==='handoff-ack-test');return !!c&&!!c.circuitData&&c.circuitData.gates.length===1&&c.circuitData.gates[0].id==='RY'&&Math.abs(Number((c.circuitData.gates[0].params||c.circuitData.gates[0].p||[])[0])-0.7853981633974483)<1e-9;});
   check(profile.name+' Save and Return restaura el circuito en la celda original',restored);
  }else check(profile.name+' retorno de circuito omitido por botón ausente',false);
  // Verify the second handoff: Open Lab -> Circuit Researcher -> Open Lab.
  if(openlab){
   await nb.evaluate(()=>window.parent.postMessage({type:'OPENQ_NAV',screen:'architect'},'*'));
   await page.waitForTimeout(350);
   await openlab.evaluate(()=>{
    circuit={qubits:1,gates:[{id:'RY',q:0,uid:1,params:[0.7853981633974483],def:{sym:'RY',bg:'#1a5fb4',code:'qc.ry(0.7853981633974483, {q})'}}]};
    document.getElementById('code-ta').value='qc = QuantumCircuit(1)\\nqc.ry(0.7853981633974483, 0)';
    openCircuitResearcher();
   });
   await page.waitForTimeout(1500);
   const researcher=page.frames().find(f=>f.url().includes('quolab-nexus-circuit-researcher.html'));
   let researcherButton=false;
   if(researcher){
    await researcher.waitForFunction(()=>{const b=document.getElementById('btn-return-save');return !!b&&getComputedStyle(b).display!=='none';},null,{timeout:8000}).catch(()=>{});
    researcherButton=await researcher.evaluate(()=>{const b=document.getElementById('btn-return-save');return !!b&&getComputedStyle(b).display!=='none';});
   }
   const diag=await page.evaluate(()=>({frames:[...document.querySelectorAll('iframe[data-openq]')].map(f=>({module:f.dataset.openq,ready:f.dataset.researchReady||null,src:f.src})),pending:!!window.__QUOLAB_PENDING_RESEARCH,active:document.querySelector('.screen.active')?.id,notice:document.querySelector('#toast')?.textContent||document.querySelector('.toast')?.textContent||''}));
   console.log(profile.name+' researcher diagnostic '+JSON.stringify({frame:!!researcher,diag}));
   check(profile.name+' Circuit Researcher muestra Return and Save al recibir el circuito',researcherButton);
   if(researcherButton){
    await researcher.evaluate(()=>document.getElementById('btn-return-save').click());
    await page.waitForTimeout(1500);
    const returned=await page.evaluate(()=>document.getElementById('screen-architect')?.classList.contains('active'));
    check(profile.name+' Circuit Researcher vuelve a Quantum Open Lab',returned);
    const researcherRyState=await openlab.evaluate(()=>({gates:circuit.gates.map(g=>({id:g.id,params:g.params||g.p||null,q:g.q,q2:g.q2})),code:document.getElementById('code-ta')?.value||''}));
    const returnedRy=researcherRyState.gates.find(g=>g.id==='RY');
    const researcherRy=!!returnedRy&&Math.abs(Number((returnedRy.params||[])[0])-0.7853981633974483)<1e-9;
    if(!researcherRy)console.log(profile.name+' researcher RY return diagnostic '+JSON.stringify(researcherRyState));
    check(profile.name+' Researcher conserva RY y su parámetro exacto',researcherRy);
    const singleReturn=await researcher.evaluate(()=>document.querySelectorAll('#btn-return-save,#btn-return-back').length===1);
    check(profile.name+' Researcher muestra un solo botón de regreso',singleReturn);
    await page.evaluate(()=>QuOLabNexus.nav('home'));
    await page.waitForTimeout(450);
    const researcherCard=page.locator('#menu-grid .menu-card').filter({hasText:'QUANTUM CIRCUIT RESEARCHER'}).first();
    await researcherCard.click();
    await page.waitForTimeout(900);
    const standalone=await researcher.evaluate(()=>({
      returnVisible:getComputedStyle(document.getElementById('btn-return-save')).display!=='none',
      gateCount:document.querySelectorAll('#csvg .gate').length,
      meta:document.getElementById('meta').textContent
    }));
    check(profile.name+' acceso directo desde menú oculta Return and Save',!standalone.returnVisible);
    check(profile.name+' acceso directo inicia sin circuito anterior',standalone.gateCount===0&&standalone.meta.includes('New research session'));
   }else check(profile.name+' retorno de Researcher omitido por botón ausente',false);
  }
  check(profile.name+' shell y módulos sin errores JS',errors.length===0,errors.slice(0,3).join(' | '));
  await ctx.close();
 }
 await browser.close();server.kill('SIGTERM');fs.rmSync(TMP,{recursive:true,force:true});
 console.log('\n'+pass+'/'+total+' comprobaciones correctas');
 if(pass!==total)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
