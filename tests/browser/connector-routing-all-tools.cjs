'use strict';
/* Live/local end-to-end CPU connector routing for all four Quantum tools.
   Uses disposable *.test endpoints intercepted by Playwright; never calls real providers or uses real keys. */
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const FOUNDER = 'https://founder.test';
const MODULES = [
  { title:'QUANTUM OPEN LAB', screen:'architect', file:'quolab-nexus-architect.html', tool:'open_lab', module:'architect', id:'open_lab' },
  { title:'QUANTUM NOTEBOOK', screen:'architect-pro', file:'quolab-nexus-quantum-notebook.html', tool:'notebook', module:'architect-pro', id:'notebook' },
  { title:'QUANTUM PUZZLE', screen:'quantum-puzzle', file:'quolab-nexus-quantum-puzzle.html', tool:'apps', module:'quantum-puzzle', id:'apps' },
  { title:'QUANTUM APP STUDIO', screen:'quantum-puzzle', file:'quolab-nexus-app-studio.html', tool:'app_studio', module:'quantum-app-studio', id:'app_studio' }
];

async function waitForServer() {
  for (let i=0;i<80;i++) { try { if ((await fetch(BASE)).ok) return; } catch (_) {} await new Promise(r=>setTimeout(r,250)); }
  throw new Error('Local test server did not start.');
}
async function bootShell(page) {
  await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForFunction(()=>!!window.QuOLabNexusConnectors &&
    document.querySelectorAll('#menu-grid .menu-card').length>=5 &&
    document.getElementById('splash')?.classList.contains('hidden'),undefined,{timeout:30000});
  await page.waitForFunction(()=>!!window.configSync && window.configSync.isReady===true,undefined,{timeout:20000});
}
async function openModule(page,m) {
  if (!await page.locator('#screen-home.active').count()) {
    const active=await page.locator('.screen.active').first().getAttribute('id');
    if(active && active!=='screen-home') await page.locator('#'+active+' .btn-back').click();
    await page.waitForFunction(()=>document.getElementById('screen-home')?.classList.contains('active'),undefined,{timeout:8000});
  }
  if(m.id!=='app_studio') {
    await page.locator('#menu-grid .menu-card').filter({hasText:m.title}).first().click();
    await page.waitForFunction(s=>document.getElementById('screen-'+s)?.classList.contains('active'),m.screen,{timeout:10000});
    await page.waitForFunction(s=>{
      const f=document.querySelector('#'+s+'-wrap iframe');
      try{return !!f && f.contentDocument.readyState==='complete' && !!f.contentWindow.QuOLabNexusReady;}catch(_){return false;}
    },m.screen,{timeout:30000});
  }
}
async function moduleFrame(page,m) {
  await page.waitForFunction(file=>Array.from(document.querySelectorAll('iframe')).some(el=>el.src.includes(file)),m.file,{timeout:20000}).catch(()=>{});
  const frame=page.frames().find(f=>f.url().includes(m.file));
  if(!frame) throw new Error('Module iframe not found: '+m.file);
  await frame.evaluate(()=>window.QuOLabNexusReady);
  return frame;
}
async function apiCall(page,m,options) {
  const frame=await moduleFrame(page,m);
  return frame.evaluate(async o=>{
    try {
      await window.QuOLabNexusReady;
      const r=await window.QuOLabNexusCore.api.request('cpu',o);
      return {ok:true,status:r.status,source:r.source,connector:r.connector||null,text:r.text};
    } catch(e) { return {ok:false,error:String(e&&e.message||e)}; }
  },options);
}

(async()=>{
  const server=process.env.BASE_URL ? null : spawn('python3',['-m','http.server','4173','--bind','127.0.0.1'],{stdio:'ignore'});
  let browser;
  try {
    await waitForServer();
    browser=await chromium.launch({headless:true,args:['--no-sandbox']});
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    const page=await context.newPage();
    const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
    const hits={a:0,b:0,c:0,d:0,founder:0,bad:0};
    await context.route(/^https:\/\/rtkcfbnoqbivylejhspv\.supabase\.co\//,r=>r.fulfill({status:200,headers:cors,contentType:'application/json',body:'[]'}));
    await context.route(/^https:\/\/(a|b|c|d|founder|bad)\.test\//,async route=>{
      const req=route.request(),host=new URL(req.url()).hostname.split('.')[0];
      if(req.method()==='OPTIONS') return route.fulfill({status:204,headers:cors});
      if(!new URL(req.url()).pathname.endsWith('/route-probe')) return route.fulfill({status:200,headers:cors,contentType:'application/json',body:'{}'});
      hits[host]++;
      if(host==='bad') return route.abort('failed');
      return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({marker:host})});
    });
    await context.route('https://esm.sh/**',r=>r.abort());
    await bootShell(page);
    await page.evaluate(url=>localStorage.setItem('nexus_colab_url',url),FOUNDER);
    const ids=await page.evaluate(async()=>{
      const NC=window.QuOLabNexusConnectors;
      const out={};
      for(const [key,tool,base] of [['a','open_lab','https://a.test/v1'],['b','notebook','https://b.test/v1'],['c','apps','https://c.test/v1'],['d','app_studio','https://d.test/v1']]){
        const rec=await NC.Make.ext({name:'CI '+key.toUpperCase(),category:'classical',baseUrl:base,auth:'apikey',secret:'dummy-test-key',usage:'always',tools:[]});
        NC.Store.upsert(rec); NC.Assignments.bind(rec.id,tool,'cpu'); out[key]=rec.id;
      }
      return out;
    });
    const report={status:'passed',tools:{},founder:{},failure:{},puzzleMulti:{}};
    for(const m of MODULES){
      await openModule(page,m);
      const key=m.tool==='open_lab'?'a':m.tool==='notebook'?'b':m.tool==='apps'?'c':'d';
      const r=await apiCall(page,m,{method:'POST',path:'/route-probe',body:{tool:m.tool}});
      report.tools[m.tool]={source:r.source||null,connector:r.connector===ids[key]?key:r.connector||null,status:r.status||null,marker:(()=>{try{return JSON.parse(r.text||'{}').marker||null}catch(_){return null}})(),error:r.error||null};
      if(!r.ok || r.source!=='nexus' || r.connector!==ids[key] || report.tools[m.tool].marker!==key) report.status='failed';
    }
    // With no connector assigned, each module must use the configured Founder CPU service.
    for(const m of MODULES){
      await page.evaluate(({id,tool})=>window.QuOLabNexusConnectors.Assignments.unbind(id,tool),{id:ids[m.tool==='open_lab'?'a':m.tool==='notebook'?'b':m.tool==='apps'?'c':'d'],tool:m.tool});
      await openModule(page,m);
      const r=await apiCall(page,m,{method:'POST',path:'/route-probe',body:{tool:m.tool}});
      const marker=(()=>{try{return JSON.parse(r.text||'{}').marker||null}catch(_){return null}})();
      report.founder[m.tool]={source:r.source||null,marker,error:r.error||null};
      if(!r.ok || r.source!=='founder' || marker!=='founder') report.status='failed';
    }
    // Assign a deliberately failing CPU connector to every tool, one at a time.
    const bad=await page.evaluate(async()=>{
      const NC=window.QuOLabNexusConnectors;
      const rec=await NC.Make.ext({name:'CI BAD CPU',category:'classical',baseUrl:'https://bad.test/v1',auth:'apikey',secret:'dummy-test-key',usage:'always',tools:[]});
      NC.Store.upsert(rec); return rec.id;
    });
    for(const m of MODULES){
      await page.evaluate(({id,tool})=>window.QuOLabNexusConnectors.Assignments.bind(id,tool,'cpu'),{id:bad,tool:m.tool});
      const before=hits.bad;
      await openModule(page,m);
      const r=await apiCall(page,m,{method:'POST',path:'/route-probe',body:{tool:m.tool}});
      report.failure[m.tool]={failed:!r.ok,error:r.error||null,badEndpointHits:hits.bad-before};
      if(r.ok || hits.bad-before!==1 || !/failed|reach|network|route|connector/i.test(r.error||'')) report.status='failed';
      await page.evaluate(({id,tool})=>window.QuOLabNexusConnectors.Assignments.unbind(id,tool),{id:bad,tool:m.tool});
    }
    // Quantum Puzzle supports multiple CPU connectors: safe GET retries the next assigned connector.
    const puzzle=MODULES.find(m=>m.tool==='apps');
    const puzzleIds=await page.evaluate(async()=>{
      const NC=window.QuOLabNexusConnectors;
      const badRec=await NC.Make.ext({name:'Puzzle bad',category:'classical',baseUrl:'https://bad.test/v1',auth:'apikey',secret:'dummy',usage:'always',tools:[]});
      const goodRec=await NC.Make.ext({name:'Puzzle good',category:'classical',baseUrl:'https://c.test/v1',auth:'apikey',secret:'dummy',usage:'always',tools:[]});
      NC.Store.upsert(badRec); NC.Store.upsert(goodRec);
      NC.Assignments.bind(badRec.id,'apps','cpu'); NC.Assignments.bind(goodRec.id,'apps','cpu');
      return {bad:badRec.id,good:goodRec.id};
    });
    await openModule(page,puzzle);
    const beforeBad=hits.bad,beforeC=hits.c;
    const multi=await apiCall(page,puzzle,{method:'GET',path:'/route-probe'});
    report.puzzleMulti={ok:multi.ok,source:multi.source||null,connector:multi.connector===puzzleIds.good?'good':multi.connector||null,badHits:hits.bad-beforeBad,goodHits:hits.c-beforeC,error:multi.error||null};
    if(!multi.ok || multi.source!=='nexus' || multi.connector!==puzzleIds.good || hits.bad-beforeBad!==1 || hits.c-beforeC!==1) report.status='failed';

    // Remove only the temporary CI connectors and assignments.
    await page.evaluate(all=>{
      const NC=window.QuOLabNexusConnectors;
      for(const id of all) NC.Store.remove(id);
    },[...Object.values(ids),bad,puzzleIds.bad,puzzleIds.good]);
    const cleanup=await page.evaluate(()=>({connectors:window.QuOLabNexusConnectors.Store.all().filter(r=>/^CI |^Puzzle /.test(r.name)).length,routes:window.QuOLabNexusConnectors.describeRoutes().routes.filter(r=>r.connectors.some(c=>/^CI |^Puzzle /.test(c.name))).length}));
    report.cleanup=cleanup;
    if(cleanup.connectors!==0 || cleanup.routes!==0) report.status='failed';
    report.hits=hits;
    report.failures=report.status==='passed'?[]:['One or more per-tool connector assertions failed.'];
    console.log(JSON.stringify(report,null,2));
    await context.close();
    if(report.status!=='passed') process.exitCode=1;
  } catch(e){console.error(e);process.exitCode=1;}
  finally {if(browser) await browser.close();if(server) server.kill('SIGTERM');}
})();
