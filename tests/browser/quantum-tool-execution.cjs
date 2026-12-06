'use strict';
/* Actual execution-path smoke tests: the four tool UIs must invoke their assigned CPU connector. */
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const MODULES = [
  { title:'QUANTUM OPEN LAB', screen:'architect', file:'quolab-nexus-architect.html', tool:'open_lab' },
  { title:'QUANTUM NOTEBOOK', screen:'architect-pro', file:'quolab-nexus-quantum-notebook.html', tool:'notebook' },
  { title:'QUANTUM PUZZLE', screen:'quantum-puzzle', file:'quolab-nexus-quantum-puzzle.html', tool:'apps' }
];
async function waitForServer(){for(let i=0;i<80;i++){try{if((await fetch(BASE)).ok)return;}catch(_){}await new Promise(r=>setTimeout(r,250));}throw new Error('Test server did not start');}
async function bootShell(page){
  await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>!!window.QuOLabNexusConnectors&&document.querySelectorAll('#menu-grid .menu-card').length>=5&&document.getElementById('splash')?.classList.contains('hidden'),undefined,{timeout:45000});
  await page.waitForFunction(()=>!!window.configSync&&window.configSync.isReady===true,undefined,{timeout:30000});
}
async function openModule(page,m){
  const active=await page.locator('.screen.active').first().getAttribute('id').catch(()=>null);
  if(active&&active!=='screen-home'){
    await page.locator('#'+active+' .btn-back').click().catch(()=>{});
    await page.waitForFunction(()=>document.getElementById('screen-home')?.classList.contains('active'),undefined,{timeout:10000});
  }
  await page.locator('#menu-grid .menu-card').filter({hasText:m.title}).first().click();
  await page.waitForFunction(s=>document.getElementById('screen-'+s)?.classList.contains('active'),m.screen,{timeout:15000});
  await page.waitForFunction(s=>{
    const el=document.querySelector('#'+s+'-wrap iframe');
    try{return !!el&&!!el.contentWindow.QuOLabNexusReady;}catch(_){return false;}
  },m.screen,{timeout:30000});
}
async function findFrame(page,file){
  const frame=page.frames().find(f=>f.url().includes(file));
  if(!frame)throw new Error('Module frame missing: '+file);
  await frame.evaluate(()=>window.QuOLabNexusReady);
  return frame;
}
async function waitForPyCall(frame,iframeId){
  await frame.waitForFunction(id=>{
    const el=document.getElementById(id);
    try{return !!el&&!!el.contentWindow&&typeof el.contentWindow.pyCall==='function';}catch(_){return false;}
  },iframeId,{timeout:12000});
}
(async()=>{
  const server=process.env.BASE_URL?null:spawn('python3',['-m','http.server','4173','--bind','127.0.0.1'],{stdio:'ignore'});
  let browser;
  try{
    await waitForServer();
    browser=await chromium.launch({headless:true,args:['--no-sandbox']});
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    const page=await context.newPage();
    const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
    const hits={a:0,b:0,c:0,d:0};
    await context.route(/^https:\/\/rtkcfbnoqbivylejhspv\.supabase\.co\//,r=>r.fulfill({status:200,headers:cors,contentType:'application/json',body:'[]'}));
    await context.route(/^https:\/\/(a|b|c|d)\.test\//,async route=>{
      const req=route.request(),host=new URL(req.url()).hostname.split('.')[0],path=new URL(req.url()).pathname;
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
      if(/\/(run|run\/predict|health|health\/predict)$/.test(path)){
        hits[host]++;
        const payload=path.endsWith('/run/predict')||path.endsWith('/health/predict')
          ? {data:[path.endsWith('/health/predict')?{libs:['qiskit']}:{success:true,output:'EXECUTED_'+host.toUpperCase()}]}
          : {success:true,output:'EXECUTED_'+host.toUpperCase()};
        return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(payload)});
      }
      return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({marker:host})});
    });
    await context.route('https://esm.sh/**',r=>r.abort());
    await bootShell(page);
    await page.evaluate(()=>['nexus_colab_url','openq_colab_url','qcol_colab_url'].forEach(k=>localStorage.removeItem(k)));
    const ids=await page.evaluate(async()=>{
      const NC=window.QuOLabNexusConnectors,out={};
      for(const [key,tool] of [['a','open_lab'],['b','notebook'],['c','apps'],['d','app_studio']]){
        const rec=await NC.Make.ext({name:'EXEC '+key.toUpperCase(),category:'classical',baseUrl:'https://'+key+'.test/v1',auth:'apikey',secret:'dummy-test-key',usage:'always',tools:[]});
        NC.Store.upsert(rec);NC.Assignments.bind(rec.id,tool,'cpu');out[key]=rec.id;
      }
      return out;
    });
    const report={status:'passed',open_lab:null,notebook:null,puzzle:null,app_studio:null,hits,cleanup:null};

    // Quantum Open Lab: invoke the same runServerCode function wired to its RUN button.
    await openModule(page,MODULES[0]);
    const open=await findFrame(page,MODULES[0].file);
    await open.waitForFunction(()=>document.getElementById('eng-badge')?.textContent.includes('NEXUS CONNECTOR ACTIVE'),undefined,{timeout:12000});
    report.open_lab=await open.evaluate(async()=>{
      document.getElementById('code-ta').value='from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 1)\nqc.h(0)\nqc.measure(0, 0)';
      await runServerCode();
      return {output:document.getElementById('out-body').innerText,engineStatus:document.getElementById('eng-badge')?.textContent||''};
    });
    if(!report.open_lab.output.includes('EXECUTED_A'))report.status='failed';

    // Quantum Notebook: run an actual circuit cell, not a direct broker probe.
    await openModule(page,MODULES[1]);
    const notebook=await findFrame(page,MODULES[1].file);
    await notebook.waitForFunction(()=>document.getElementById('eng-badge')?.textContent.includes('NEXUS CONNECTOR ACTIVE'),undefined,{timeout:15000});
    report.notebook=await notebook.evaluate(async()=>{
      if(!cells.length)addCellAt(-1,'circuit');
      const cell=cells[0];cell.type='circuit';
      cell.hiddenCode='from qiskit import QuantumCircuit\nqc = QuantumCircuit(1, 1)\nqc.h(0)\nqc.measure(0, 0)\nprint("NOTEBOOK_CPU_OK")';
      cell.circuitData={qubits:1,gates:[]};
      renderCells();
      await runCell(cell.id);
      return {output:document.getElementById('out-'+cell.id)?.innerText||'',engineStatus:document.getElementById('eng-badge')?.textContent||'',cellId:cell.id};
    });
    if(!report.notebook.output.includes('EXECUTED_B'))report.status='failed';

    // Quantum Puzzle: the assigned CPU connector must supply the virtual endpoint
    // even when no Founder URL is configured.
    await openModule(page,MODULES[2]);
    const puzzle=await findFrame(page,MODULES[2].file);
    await puzzle.waitForFunction(()=>!!window.quantumSync&&window.quantumSync.isReady===true,undefined,{timeout:15000});
    const puzzleGlobals=await puzzle.evaluate(()=>({currentUserType:typeof currentUser,notificationType:typeof window.showNotification}));
    if(puzzleGlobals.currentUserType==='undefined'||puzzleGlobals.notificationType!=='function')
      throw new Error('Quantum Puzzle globals are not initialized: '+JSON.stringify(puzzleGlobals));
    const puzzleSetup=await puzzle.evaluate(async connectorId=>{
      const app={
        id:'ci-puzzle-execution',title:'CPU route test',name:'CPU route test',desc:'Automated runner check',
        python_code:'def ping():\n    return "PUZZLE_CPU_OK"',
        html_code:'<!doctype html><html><head><meta charset="utf-8"></head><body><button id="run" onclick="window.pyCall(\'ping\').then(v=>document.body.dataset.result=String(v)).catch(e=>document.body.dataset.error=e.message)">Run</button></body></html>',
        server_url:'',nexusSlot:'cpu',nexusConnectorId:connectorId,nexusModule:'quantum-puzzle'
      };
      window.quantumSync=window.quantumSync||{};
      window.quantumSync.publishedApps=[app];
      window.quantumSync.isReady=true;
      await window.renderPublishedApps();
      const button=document.querySelector('.btn-execute');
      const originalExecute=window.executeQuantumApp;
      let invoked=false;
      if(typeof originalExecute==='function')window.executeQuantumApp=function(id){invoked=true;return originalExecute(id);};
      window.__puzzleTestErrors=[];
      window.__puzzleTestNotifications=[];
      window.addEventListener('error',e=>window.__puzzleTestErrors.push(String(e.message||'error')));
      window.addEventListener('unhandledrejection',e=>window.__puzzleTestErrors.push(String(e.reason?.message||e.reason||'rejection')));
      const originalNotify=window.showNotification;
      if(typeof originalNotify==='function')window.showNotification=function(message){window.__puzzleTestNotifications.push(String(message));return originalNotify(message);};
      if(button)button.click();
      return {cards:document.querySelectorAll('.btn-execute').length,executeType:typeof originalExecute,clicked:!!button,invoked};
    },ids.c);
    if(puzzleSetup.cards!==1||puzzleSetup.executeType!=='function'||!puzzleSetup.clicked||!puzzleSetup.invoked)throw new Error('Quantum Puzzle public Run action did not fire: '+JSON.stringify(puzzleSetup));
    try{
      await puzzle.waitForFunction(()=>!!document.getElementById('execIframe')?.srcdoc,undefined,{timeout:15000});
    }catch(error){
      const diagnostic=await puzzle.evaluate(()=>({modalOpen:document.getElementById('execAppModal')?.classList.contains('open'),srcdocLength:document.getElementById('execIframe')?.srcdoc?.length||0,loading:document.getElementById('execLoading')?.style.display||'',messages:window.__puzzleTestNotifications||[],errors:window.__puzzleTestErrors||[]}));
      throw new Error('Quantum Puzzle did not create its runner document: '+JSON.stringify(diagnostic)+'; '+error.message);
    }
    let puzzleExecFrame=null;
    for(let attempt=0;attempt<30&&!puzzleExecFrame;attempt++){
      puzzleExecFrame=page.frames().find(f=>f.parentFrame()===puzzle&&f.url().startsWith('about:srcdoc'));
      if(!puzzleExecFrame)await page.waitForTimeout(100);
    }
    if(!puzzleExecFrame)throw new Error('Quantum Puzzle sandboxed runner frame did not appear');
    await puzzleExecFrame.waitForFunction(()=>typeof window.pyCall==='function',undefined,{timeout:12000});
    await puzzleExecFrame.locator('#run').click();
    await puzzleExecFrame.waitForFunction(()=>!!(document.body.dataset.result||document.body.dataset.error),undefined,{timeout:15000});
    report.puzzle={cards:puzzleSetup.cards,...await puzzleExecFrame.evaluate(()=>({result:document.body.dataset.result||'',error:document.body.dataset.error||''}))};

    // Close the Puzzle runner overlay before opening the nested App Studio modal.
    await puzzle.evaluate(()=>document.getElementById('execAppModal')?.classList.remove('open'));
    // Quantum App Studio: open a new app, preview it, and invoke its Python bridge.
    await puzzle.evaluate(()=>openQuantumAppStudio());
    const studio=page.frames().find(f=>f.url().includes('quolab-nexus-app-studio.html'));
    if(!studio)throw new Error('Nested Quantum App Studio iframe missing');
    await studio.evaluate(()=>window.QuOLabNexusReady);
    const studioRepository=await studio.evaluate(()=>Array.from(document.querySelectorAll('.project-card')).map(card=>card.innerText||''));
    if(studioRepository.some(text=>text.includes('CPU route test')))
      throw new Error('Quantum App Studio must not merge Puzzle public apps into its private local repository');
    await studio.locator('#new-project-btn').click();
    await studio.waitForFunction(()=>!document.getElementById('editor-screen').classList.contains('hidden'),undefined,{timeout:10000});
    await studio.locator('#python-editor').fill('def ping():\n    return "APP_STUDIO_CPU_OK"');
    await studio.locator('#html-editor').fill('<!doctype html><html><head><meta charset="utf-8"></head><body><button id="run" onclick="window.pyCall(\'ping\').then(v=>document.body.dataset.result=String(v)).catch(e=>document.body.dataset.error=e.message)">Run</button></body></html>');
    await studio.locator('#preview-run-btn').click();
    await waitForPyCall(studio,'preview-iframe');
    report.app_studio=await studio.evaluate(async()=>{
      const iframe=document.getElementById('preview-iframe');
      iframe.contentDocument.getElementById('run').click();
      await new Promise((resolve,reject)=>{
        const start=Date.now(),timer=setInterval(()=>{
          const body=iframe.contentDocument?.body;
          if(body?.dataset.result||body?.dataset.error){clearInterval(timer);resolve();}
          else if(Date.now()-start>15000){clearInterval(timer);reject(new Error('App Studio CPU call timed out'));}
        },50);
      });
      return {result:iframe.contentDocument.body.dataset.result||'',error:iframe.contentDocument.body.dataset.error||''};
    });
    if(report.app_studio.result!=='EXECUTED_D'||report.app_studio.error)report.status='failed';

    report.hits=hits;
    if(hits.a<1||hits.b<1||hits.c<1||hits.d<1)report.status='failed';
    await page.evaluate(all=>all.forEach(id=>window.QuOLabNexusConnectors.Store.remove(id)),Object.values(ids));
    report.cleanup=await page.evaluate(()=>({
      connectors:window.QuOLabNexusConnectors.Store.all().filter(r=>/^EXEC /.test(r.name)).length,
      routes:window.QuOLabNexusConnectors.describeRoutes().routes.filter(r=>r.connectors.some(c=>/^EXEC /.test(c.name))).length
    }));
    if(report.cleanup.connectors||report.cleanup.routes)report.status='failed';
    console.log(JSON.stringify(report,null,2));
    await context.close();
    if(report.status!=='passed')process.exitCode=1;
  }catch(error){console.error(error);process.exitCode=1;}
  finally{if(browser)await browser.close();if(server)server.kill('SIGTERM');}
})();
