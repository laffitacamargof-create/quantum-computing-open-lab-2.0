'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const PORT = Number(new URL(BASE).port || 4173);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const server = process.env.BASE_URL ? null : spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { stdio: 'ignore' });
  let browser;
  const pageErrors = [];
  try {
    if (server) await sleep(700);
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const viewportWidth = Number(process.env.VIEWPORT_WIDTH || 1440);
    const viewportHeight = Number(process.env.VIEWPORT_HEIGHT || 900);
    const page = await browser.newPage({ viewport: { width: viewportWidth, height: viewportHeight } });
    page.on('pageerror', error => pageErrors.push(String(error && error.message || error)));
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => document.querySelectorAll('#menu-grid .menu-card').length >= 5 && document.getElementById('splash')?.classList.contains('hidden'), undefined, { timeout: 30000 });
    await page.locator('#menu-grid .menu-card').filter({ hasText: 'PROJECTS' }).first().click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('iframe')).some(f => f.src.includes('quolab-nexus-projects.html')), undefined, { timeout: 15000 });
    let frame = null;
    for (let attempt = 0; attempt < 50 && !frame; attempt++) {
      frame = page.frames().find(f => f.url().includes('quolab-nexus-projects.html'));
      if (!frame) await page.waitForTimeout(100);
    }
    assert.ok(frame, 'Projects module iframe must navigate');
    await frame.waitForFunction(() => {
      const grid = document.querySelector('#content .grid');
      return !!grid && grid.children.length > 0;
    }, undefined, { timeout: 30000 });
    const state = await frame.evaluate(() => ({
      cards: document.querySelectorAll('#content .grid > *').length,
      content: document.getElementById('content')?.innerText || '',
      loading: /Loading projects/i.test(document.getElementById('content')?.innerText || ''),
      empty: /No projects yet/i.test(document.getElementById('content')?.innerText || ''),
      cloudError: /No connection to the cloud/i.test(document.getElementById('content')?.innerText || '')
    }));
    assert.ok(state.cards > 0, 'Public project records must render as visible cards');
    assert.equal(state.loading, false, 'Projects must leave the loading state');
    assert.equal(state.empty, false, 'Projects must not show the empty-catalogue state when records exist');
    assert.equal(state.cloudError, false, 'Projects must not report a cloud connection error');

    // Exercise the complete user path, not just catalogue rendering:
    // Supabase row -> RepoSync.getContent -> Projects postMessage -> shell -> Notebook iframe.
    const notebookCard = frame.locator('#content .card').filter({ hasText: 'New Notebook' }).first();
    assert.ok(await notebookCard.count(), 'At least one public notebook card must be available');
    const expectedTitle = (await notebookCard.locator('.card-title').innerText()).trim();
    assert.equal(expectedTitle, 'New Notebook', 'The New Notebook acceptance case must be selected explicitly');
    await notebookCard.locator('.btn-exec').click();
    let notebookFrame = null;
    for (let attempt = 0; attempt < 80 && !notebookFrame; attempt++) {
      notebookFrame = page.frames().find(f => f.url().includes('quolab-nexus-quantum-notebook.html')) || null;
      if (!notebookFrame) await page.waitForTimeout(125);
    }
    assert.ok(notebookFrame, 'Quantum Notebook iframe must be opened from Projects');
    await notebookFrame.waitForFunction((title) => {
      const name = document.getElementById('nb-name-inp');
      const badge = document.getElementById('expo-badge');
      const cells = document.querySelectorAll('#nb-scroll .nb-cell');
      return !!name && name.value === title &&
        !!badge && getComputedStyle(badge).display !== 'none' &&
        cells.length > 0 &&
        window.__QUOLAB_EXPOSITION_ACK?.title === title && window.__QUOLAB_EXPOSITION_ACK?.ok === true;
    }, expectedTitle, { timeout: 20000 });
    const opened = await notebookFrame.evaluate(() => ({
      title: document.getElementById('nb-name-inp')?.value || '',
      cells: document.querySelectorAll('#nb-scroll .nb-cell').length,
      exposition: getComputedStyle(document.getElementById('expo-badge')).display !== 'none',
      circuitSourceVisible: !!document.querySelector('.circ-source-preview'),
      sourceLength: cells.find(c => c.type === 'circuit')?.hiddenCode?.length || 0,
      gateArray: Array.isArray(cells.find(c => c.type === 'circuit')?.circuitData?.gates),
      sourcePreviewInNormalMode: (() => {
        const previousMode = _expositionMode;
        try { _expositionMode = false; return !!buildCellEl(cells.find(c => c.type === 'circuit'), 0).querySelector('.circ-source-preview'); }
        finally { _expositionMode = previousMode; }
      })(),
      cellTypes: cells.map(c => c.type)
    }));
    assert.equal(opened.title, expectedTitle, 'The database notebook title must reach Quantum Notebook');
    assert.ok(opened.cells > 0, 'The database notebook cells must render in Quantum Notebook');
    assert.equal(opened.exposition, true, 'Public notebooks must open in read-only exposition mode');
    assert.equal(opened.circuitSourceVisible, false, 'Saved circuit source must stay hidden in exposition mode');
    assert.ok(opened.sourceLength > 0, 'New Notebook hiddenCode must be preserved');
    assert.equal(opened.gateArray, true, 'New Notebook circuitData.gates must remain an array');
    assert.equal(opened.sourcePreviewInNormalMode, false, 'Saved circuit source must stay hidden in normal Notebook mode');
    assert.deepEqual(opened.cellTypes, ['circuit'], 'New Notebook cell order and type must be preserved');
    console.log('PASS: Projects loads ' + state.cards + ' Supabase cards and opens notebook "' + opened.title + '" with ' + opened.cells + ' database-backed cells');
    // Verify the larger, markdown-heavy record in the same single Projects repository.
    await notebookFrame.locator('#btn-back').click();
    await frame.waitForFunction(() => !!document.querySelector('#content .grid .card'), undefined, { timeout: 15000 });
    const fullNotebookCard = frame.locator('#content .card').filter({ hasText: 'nanotecnologia_computacion_cuantica' }).first();
    assert.ok(await fullNotebookCard.count(), 'The full 8-cell notebook must exist in the central Projects repository');
    // Reproduce the partial MathJax-loading state that previously threw from renderCell.
    await notebookFrame.evaluate(() => { window.MathJax = {}; });
    await fullNotebookCard.locator('.btn-exec').click();
    await notebookFrame.waitForFunction(() => {
      const cells = Array.from(document.querySelectorAll('#nb-scroll .nb-cell'));
      return cells.length === 8 &&
        window.__QUOLAB_EXPOSITION_ACK?.title === 'nanotecnologia_computacion_cuantica' &&
        window.__QUOLAB_EXPOSITION_ACK?.ok === true &&
        !!document.querySelector('#nb-scroll .cell-md-rendered') &&
        (document.querySelector('#nb-scroll .cell-md-rendered')?.innerText || '').includes('Nanotecnología');
    }, undefined, { timeout: 20000 });
    const fullOpened = await notebookFrame.evaluate(() => ({
      title: document.getElementById('nb-name-inp')?.value || '',
      cells: document.querySelectorAll('#nb-scroll .nb-cell').length,
      markdown: Array.from(document.querySelectorAll('#nb-scroll .cell-md-rendered')).map(x => x.innerText).join('\\n'),
      circuitSource: document.querySelector('.circ-source-preview')?.textContent || '',
      sourceLength: cells.find(c => c.type === 'circuit')?.hiddenCode?.length || 0,
      gateArray: Array.isArray(cells.find(c => c.type === 'circuit')?.circuitData?.gates),
      sourceMatches: (document.querySelector('.circ-source-preview')?.textContent || '').trim() === (cells.find(c => c.type === 'circuit')?.hiddenCode || '').trim(),
      normalModeCircuitSource: (() => {
        const previousMode = _expositionMode;
        try {
          _expositionMode = false;
          return buildCellEl(cells.find(c => c.type === 'circuit'), 0).querySelector('.circ-source-preview')?.textContent || '';
        } finally { _expositionMode = previousMode; }
      })(),
      cellTypes: cells.map(c => c.type)
    }));
    assert.equal(fullOpened.title, 'nanotecnologia_computacion_cuantica');
    assert.equal(fullOpened.cells, 8, 'All 8 database cells must reach Quantum Notebook');
    assert.match(fullOpened.markdown, /Nanotecnología/);
    assert.match(fullOpened.circuitSource, /from qiskit/i, 'The final circuit cell source must be visible');
    assert.ok(fullOpened.sourceLength > 0, 'The 8-cell notebook hiddenCode must be preserved');
    assert.equal(fullOpened.gateArray, true, 'The 8-cell notebook circuitData.gates must remain an array');
    assert.equal(fullOpened.sourceMatches, true, 'The 8-cell circuit source must match hiddenCode');
    assert.equal(fullOpened.normalModeCircuitSource.trim(), fullOpened.circuitSource.trim(), 'The full notebook circuit source must render in normal Notebook mode');
    assert.equal(pageErrors.some(message => /typesetPromise/i.test(message)), false, 'Missing MathJax.typesetPromise must not break Markdown cell rendering');
    assert.deepEqual(fullOpened.cellTypes, ['markdown','markdown','markdown','markdown','markdown','markdown','markdown','circuit'], 'The original 7 Markdown + 1 circuit order must be preserved');
    console.log('PASS: the central Projects repository opens the full 8-cell notebook, including Markdown and circuit source');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) server.kill('SIGTERM');
  }
})();
