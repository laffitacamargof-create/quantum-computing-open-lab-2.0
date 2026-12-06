'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const shell = fs.readFileSync('index.html', 'utf8');
const gateway = fs.readFileSync('supabase/functions/quolab-nexus-ai/index.ts', 'utf8');

assert.match(shell, /auth\/v1\/signup[\s\S]*?quolab-nexus-ai/,
  'QNexusAi must obtain a real anonymous Supabase session before calling the gateway');
assert.match(shell, /['"]Authorization['"]\s*:\s*['"]Bearer ['"]\s*\+\s*accessToken/,
  'QNexusAi must send the Supabase session JWT, not the publishable key as a user token');
assert.match(gateway, /if\s*\(user\.is_anonymous\s*!==\s*true\)\s*\{/,
  'The gateway must accept anonymous Supabase sessions used by guest QNexusAi');
assert.match(gateway, /withinRateLimit\(user\.id\)/,
  'Anonymous access must remain rate-limited per Supabase user id');
assert.match(gateway, /profile\.account_status\s*!==\s*["']active["']/,
  'Registered users must still require an active QuOLab profile');
assert.doesNotMatch(gateway, /user\.is_anonymous\s*!==\s*false[^\n]*signed_in_user_required/,
  'The old signed_in_user_required rejection must not block anonymous guest sessions');

console.log('PASS: QNexusAi anonymous-session auth, per-user rate limiting, and registered-profile guard');
