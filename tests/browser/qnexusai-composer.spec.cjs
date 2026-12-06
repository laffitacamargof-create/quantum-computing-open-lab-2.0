const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('requestfailed', request => failedRequests.push(request.url() + ' :: ' + (request.failure()?.errorText || 'failed')));
  // Exercise the native textarea path deterministically, including on desktop.
  await page.route('https://esm.sh/**', route => route.abort());
  await page.goto('http://127.0.0.1:4173/?nexus-test=1');
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
  await page.locator('.hdr-right button.ai-btn').click();
  const diagnostics = await page.evaluate(() => ({
    readyState: document.readyState,
    href: location.href,
    editorMode: window.__NEXUS_EDITOR_MODE ?? null,
    globalType: typeof window.QuOLabNexus,
    hookType: typeof window.QuOLabNexus?._testAddAIMsg,
    editorExists: !!document.querySelector('#ai-editor'),
    fallbackExists: !!document.querySelector('#ai-editor textarea.ai-editor-fallback'),
    bodyText: document.body.innerText.slice(0, 300)
  }));
  if (diagnostics.editorMode !== 'fallback' || !diagnostics.fallbackExists || diagnostics.hookType !== 'function') {
    throw new Error('QNexusAi browser boot diagnostics: ' + JSON.stringify({ diagnostics, pageErrors, consoleErrors, failedRequests }));
  }
});

test('fallback composer hides the pseudo placeholder and tracks typed text', async ({ page }) => {
  const editor = page.locator('#ai-editor');
  const textarea = editor.locator('textarea');
  await expect(editor).toHaveAttribute('data-editor-mode', 'fallback');
  await expect(textarea).toHaveAttribute('placeholder', 'Chat with QNexusAi…');
  await expect(textarea).toHaveAttribute('aria-label', 'Chat with QNexusAi');
  expect(await editor.evaluate(el => getComputedStyle(el, '::before').display)).toBe('none');
  await expect(editor).toHaveClass(/empty/);

  await textarea.fill('No ghost text');
  await expect(editor).not.toHaveClass(/empty/);
  expect(await editor.evaluate(el => getComputedStyle(el, '::before').display)).toBe('none');
  await expect(textarea).toHaveValue('No ghost text');
});

test('bot nexus-buttons blocks render safe clickable buttons', async ({ page }) => {
  await page.evaluate(() => window.QuOLabNexus._testAddAIMsg(
    'Choose an action.\n\n```nexus-buttons\n' +
    JSON.stringify([
      { label: 'Open Quantum Notebook', action: 'open', tool: 'architect-pro' },
      { label: 'Show connector status', action: 'prompt', text: 'Show connector routing status' }
    ]) + '\n```',
    'bot'
  ));
  const buttons = page.locator('#ai-messages .ai-action-button');
  await expect(buttons).toHaveCount(2);
  await expect(buttons.nth(0)).toHaveText('Open Quantum Notebook');
  await expect(buttons.nth(1)).toHaveText('Show connector status');
  await buttons.nth(0).click();
  await expect(page.locator('#screen-architect-pro')).toHaveClass(/active/);
});

test('invalid JSON and disallowed actions are ignored without JavaScript errors', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.evaluate(() => {
    window.QuOLabNexus._testAddAIMsg('Invalid:\n```nexus-buttons\n[{"label":"Broken"}\n```', 'bot');
    window.QuOLabNexus._testAddAIMsg(
      'Disallowed:\n```nexus-buttons\n' +
      JSON.stringify([{ label: 'Run arbitrary code', action: 'open', tool: 'evil-tool' }]) +
      '\n```',
      'bot'
    );
  });
  await expect(page.locator('#ai-messages .ai-action-button')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
