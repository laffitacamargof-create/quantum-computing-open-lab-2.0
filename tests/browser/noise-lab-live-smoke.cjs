'use strict';
/* Live end-to-end smoke test for the public QCOL Noise Lab REST service. */
const BASE = String(process.env.QCOL_NOISE_LAB_URL || 'https://francilaffita1027-qcol-noise-lab.hf.space').replace(/\/+$/, '');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(path, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(BASE + path, {
        ...options,
        headers: { accept: 'application/json', ...(options.headers || {}) },
        signal: AbortSignal.timeout(30000)
      });
      const body = await response.text();
      let data = {};
      try { data = body ? JSON.parse(body) : {}; } catch (_) {}
      if (response.ok) return data;
      const error = new Error('HTTP ' + response.status + ' ' + path + ': ' + body.slice(0, 500));
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status)) throw error;
      lastError = error;
    } catch (error) {
      lastError = error;
      if (/HTTP 4\d\d/.test(String(error.message)) && !/HTTP (408|425|429)\b/.test(error.message)) throw error;
    }
    if (attempt < 3) await sleep(3000 * (attempt + 1));
  }
  throw lastError || new Error('Noise Lab did not respond');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

(async () => {
  const health = await request('/qcol/health');
  assert(health.ok === true && health.service === 'qcol-noise-lab', 'Health endpoint returned an invalid service response');
  assert(Array.isArray(health.engines) && health.engines.includes('mqt-yaqs') && health.engines.includes('qiskit-aer'),
    'Both mqt-yaqs and qiskit-aer must be registered: ' + JSON.stringify(health.engines));

  const capabilities = await request('/qcol/capabilities');
  for (const engine of ['mqt-yaqs', 'qiskit-aer']) {
    assert(capabilities[engine] && !capabilities[engine].error, engine + ' capabilities failed: ' + JSON.stringify(capabilities[engine]));
  }

  const qasm = 'OPENQASM 3.0;\ninclude "stdgates.inc";\nqubit[1] q;\nbit[1] c;\nh q[0];\nc = measure q;\n';
  const results = {};
  for (const engine of ['mqt-yaqs', 'qiskit-aer']) {
    const result = await request('/qcol/activar_ruido', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        motor: engine,
        circuito_qasm: qasm,
        noise: { schema_version: '1.0', channels: [] },
        shots: 32,
        seed: 7
      })
    });
    assert(result.ok === true, engine + ' execution failed: ' + JSON.stringify(result));
    assert(result.counts && typeof result.counts === 'object', engine + ' returned no counts');
    const total = Object.values(result.counts).reduce((sum, count) => sum + Number(count || 0), 0);
    assert(total === 32, engine + ' returned ' + total + ' counts instead of 32');
    results[engine] = { totalShots: total, states: Object.keys(result.counts).length, elapsed: result.meta?.elapsed_s ?? null };
  }

  process.stdout.write(JSON.stringify({ status: 'passed', health, engines: results }, null, 2) + '\n');
})().catch(error => {
  console.error('Noise Lab live smoke test failed:', error);
  process.exitCode = 1;
});
