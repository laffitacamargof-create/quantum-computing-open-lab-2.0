/* ============================================================
   QuOLab Nexus — Cloud Repository
   Base común en Supabase para Notebooks / PDFs / Videos.
   Sin moderación: lo que se publica queda visible al instante.
   Solo usa la clave PÚBLICA (publishable). Nunca pongas aquí
   la clave secret/service.
   Se carga como script clásico (etiqueta script con src="repo-sync.js")
   y queda disponible como  window.QuOLabNexusRepoSync
   ============================================================ */
(function (global) {
  'use strict';

  var CFG = {
    url: 'https://rtkcfbnoqbivylejhspv.supabase.co',
    key: 'sb_publishable_xo_Fyb_LQT3T5i3LQ1JNTw_NtLm2Zjd'
  };

  var LS_KEYS    = 'qcol_repo_keys';        // { itemId: editKey }  (llaves de edición de MIS items)
  var LS_FOUNDER = 'qcol_repo_founder_key'; // llave del fundador (solo en su navegador)
  var LS_LINKS   = 'qcol_repo_links';       // { nombreLocalNotebook: itemId }
  var LS_CACHE   = 'qcol_repo_cache';       // copia de la lista para modo offline
  var MAX_BYTES  = 1900000;                 // ~1.9 MB por item (el SQL limita a 2 MB)

  var LIST_COLS = 'id,kind,slug,title,description,tags,cell_count,est_minutes,' +
                  'author_name,file_url,version,created_at,updated_at';

  /* ---------- helpers de almacenamiento local ---------- */
  function lsGet(k, def) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; }
    catch (e) { return def; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function randomKey() {
    var a = new Uint8Array(24);
    (global.crypto || global.msCrypto).getRandomValues(a);
    return Array.prototype.map.call(a, function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  }

  /* ---------- petición HTTP a Supabase ---------- */
  async function request(path, opts) {
    opts = opts || {};
    var isRpc = path.indexOf('rpc/') === 0;
    var url = isRpc ? CFG.url + '/functions/v1/quolab-nexus-admin' : CFG.url + '/rest/v1/' + path;
    var requestBody = isRpc ? { action:path.slice(4), params:opts.body || {} } : opts.body;
    var method = opts.method || 'GET';
    // Read-only requests tolerate unstable mobile links; mutations are never replayed.
    var attempts = opts.attempts || (method === 'GET' ? 2 : 1);
    var lastError = null;
    for (var attempt = 0; attempt < attempts; attempt++) {
      var ctrl = new AbortController();
      var timeout = opts.timeout || 20000;
      var timer = setTimeout(function (controller) { return function () { controller.abort(); }; }(ctrl), timeout);
      try {
        var res = await fetch(url, {
          method:method, cache:'no-store',
          // A publishable key is an API key, not a user session JWT. Send it as apikey only.
          headers:{ apikey:CFG.key, 'Content-Type':'application/json' },
          body:requestBody ? JSON.stringify(requestBody) : undefined,
          signal:ctrl.signal
        });
        var text = await res.text(), data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
        if (!res.ok) {
          var err = new Error(data && (data.error || data.message) || ('HTTP ' + res.status));
          err.status = res.status;
          if (method !== 'GET' || (res.status < 500 && res.status !== 408 && res.status !== 429)) throw err;
          lastError = err;
        } else {
          return isRpc ? data.data : data;
        }
      } catch (e) {
        lastError = e && e.name === 'AbortError' ? new Error('Supabase request timed out after ' + timeout + ' ms') : e;
        if (e && e.status && e.status < 500 && e.status !== 408 && e.status !== 429) throw e;
        if (attempt >= attempts - 1) throw lastError;
      } finally { clearTimeout(timer); }
      if (attempt < attempts - 1) {
        await new Promise(function (resolve) { setTimeout(resolve, Math.min(1000 * Math.pow(2, attempt), 12000)); });
      }
    }
    throw lastError || new Error('Supabase request failed');
  }

  function checkSize(content) {
    if (content == null) return;
    if (JSON.stringify(content).length > MAX_BYTES) {
      throw new Error('Notebook too large (max ~2 MB)');
    }
  }

  /* ---------- llaves de edición ---------- */
  function ownKey(id)      { return (lsGet(LS_KEYS, {}) || {})[id] || null; }
  function hasOwnKey(id)   { return !!ownKey(id); }
  function setOwnKey(id, k){ var m = lsGet(LS_KEYS, {}) || {}; m[id] = k; lsSet(LS_KEYS, m); }
  function delOwnKey(id)   { var m = lsGet(LS_KEYS, {}) || {}; delete m[id]; lsSet(LS_KEYS, m); }

  function getFounderKey()   { try { return localStorage.getItem(LS_FOUNDER) || ''; } catch (e) { return ''; } }
  function setFounderKey(k)  { try { localStorage.setItem(LS_FOUNDER, k); } catch (e) {} }
  function clearFounderKey() { lsDel(LS_FOUNDER); }

  async function verifyFounder(k) {
    var r = await request('rpc/repo_is_founder', { method: 'POST', body: { p_key: k } });
    return r === true;
  }

  /* ---------- vínculo notebook local -> item en la nube ---------- */
  function linkName(n) { return String(n || '').trim().toLowerCase(); }
  function getLinked(name) { return (lsGet(LS_LINKS, {}) || {})[linkName(name)] || null; }
  function link(name, id)  { var m = lsGet(LS_LINKS, {}) || {}; m[linkName(name)] = id; lsSet(LS_LINKS, m); }
  function unlinkId(id) {
    var m = lsGet(LS_LINKS, {}) || {};
    Object.keys(m).forEach(function (k) { if (m[k] === id) delete m[k]; });
    lsSet(LS_LINKS, m);
  }

  /* ---------- lectura ---------- */
  async function list() {
    try {
      var rows = await request('repo_items?select=' + LIST_COLS + '&order=created_at.desc&limit=1000', { timeout: 8000 });
      if (!Array.isArray(rows)) throw new Error('Projects catalogue response is not a valid list');
      lsSet(LS_CACHE, rows);
      return rows;
    } catch (error) {
      var cached = getCached();
      if (hasCachedCatalogue()) return cached;
      throw error;
    }
  }
  function getCached() {
    var rows = lsGet(LS_CACHE, []);
    return Array.isArray(rows) ? rows : [];
  }
  function hasCachedCatalogue() {
    try {
      var raw = localStorage.getItem(LS_CACHE);
      return raw !== null && Array.isArray(JSON.parse(raw));
    } catch (e) { return false; }
  }

  async function getOne(id, cols, timeout) {
    var rows = await request('repo_items?id=eq.' + encodeURIComponent(id) +
                             '&select=' + (cols || LIST_COLS) + '&limit=1',
                             { timeout: timeout || 10000, attempts: 1 });
    return rows && rows[0] ? rows[0] : null;
  }
  async function getContent(id, onRetry) {
    var cacheKey = 'qcol_repo_content_' + String(id);
    var cached = lsGet(cacheKey, null);
    var attempt = 0, maxAttempts = 3;
    // If the browser knows it is offline, open the last complete snapshot immediately.
    if (!navigator.onLine && cached && Array.isArray(cached.content)) return cached;
    // A stale complete snapshot is safer than a blank notebook. Without a snapshot,
    // bound retries so the UI can show an actionable error instead of spinning forever.
    while (attempt < maxAttempts) {
      try {
        var row = await getOne(id, 'id,title,description,content', 8000);
        if (!row) throw new Error('not_found');
        var content = row.content;
        if (typeof content === 'string') { try { content = JSON.parse(content); } catch (e) { content = null; } }
        if (!Array.isArray(content)) throw new Error('Notebook content is not a valid cell array');
        row.content = content;
        lsSet(cacheKey, row);
        return row;
      } catch (error) {
        if (error && (error.message === 'not_found' || (error.status && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429))) throw error;
        attempt++;
        if (cached && Array.isArray(cached.content)) return cached;
        if (typeof onRetry === 'function') { try { onRetry(error, attempt); } catch (e) {} }
        if (attempt >= maxAttempts) {
          var finalError = new Error('Could not load this notebook after ' + maxAttempts + ' attempts. Check the connection and retry; no cached copy is available.');
          finalError.cause = error;
          finalError.code = 'notebook_load_failed';
          throw finalError;
        }
        var wait = Math.min(1000 * Math.pow(2, attempt - 1), 4000);
        await new Promise(function (resolve) {
          var done = false;
          var timer = setTimeout(function () { if (!done) { done = true; window.removeEventListener('online', online); resolve(); } }, wait);
          function online() { if (!done) { done = true; clearTimeout(timer); window.removeEventListener('online', online); resolve(); } }
          window.addEventListener('online', online, { once:true });
        });
      }
    }
  }

  /* ---------- escritura (siempre vía funciones SQL) ---------- */
  // item: {kind,title,description,tags,cell_count,est_minutes,author,content,file_url,slug,founderKey}
  async function create(item) {
    var kind = item.kind || 'nb';
    var editKey = (kind === 'nb') ? randomKey() : (item.founderKey || '');
    checkSize(item.content);
    var body = {
      p_kind: kind,
      p_title: item.title,
      p_edit_key: editKey,
      p_description: item.description || '',
      p_tags: item.tags || '',
      p_cell_count: item.cell_count || 0,
      p_est_minutes: item.est_minutes || 10,
      p_author: item.author || '',
      p_file_url: item.file_url || ''
    };
    if (item.content != null) body.p_content = item.content;
    if (item.slug) body.p_slug = item.slug;
    var id = await request('rpc/repo_create', { method: 'POST', body: body });
    if (kind === 'nb') setOwnKey(id, editKey);
    // confirmed cloud creation is visible immediately, even if the next catalogue
    // refresh is offline or the browser is reloaded before polling completes.
    var now = new Date().toISOString();
    var cachedRows = getCached().filter(function (row) { return String(row.id) !== String(id); });
    cachedRows.unshift({
      id:id, kind:kind, slug:item.slug || null, title:item.title,
      description:item.description || '', tags:item.tags || '',
      cell_count:Number(item.cell_count) || 0, est_minutes:Number(item.est_minutes) || 10,
      author_name:item.author || '', file_url:item.file_url || '',
      version:1, created_at:now, updated_at:now
    });
    lsSet(LS_CACHE, cachedRows);
    if (kind === 'nb' && Array.isArray(item.content)) {
      lsSet('qcol_repo_content_' + String(id), {
        id:id, title:item.title, description:item.description || '',
        content:item.content, updated_at:now
      });
    }
    return id;
  }

  // fields: solo se envían los que vengan definidos
  async function update(id, key, fields) {
    fields = fields || {};
    checkSize(fields.content);
    var map = {
      title: 'p_title', description: 'p_description', tags: 'p_tags',
      cell_count: 'p_cell_count', est_minutes: 'p_est_minutes',
      content: 'p_content', file_url: 'p_file_url'
    };
    var body = { p_id: id, p_key: key };
    Object.keys(map).forEach(function (f) {
      if (fields[f] !== undefined && fields[f] !== null) body[map[f]] = fields[f];
    });
    await request('rpc/repo_update', { method: 'POST', body: body });
    var cachedRows = getCached();
    if (fields.content !== undefined) {
      var cacheKey = 'qcol_repo_content_' + String(id), snapshot = lsGet(cacheKey, null);
      if (!snapshot || typeof snapshot !== 'object') {
        snapshot = cachedRows.find(function (row) { return String(row.id) === String(id); }) || { id:id };
      }
      snapshot.content = fields.content;
      snapshot.updated_at = new Date().toISOString();
      lsSet(cacheKey, snapshot);
    }
    if (Array.isArray(cachedRows)) {
      var cachedIndex = cachedRows.findIndex(function (row) { return String(row.id) === String(id); });
      if (cachedIndex >= 0) {
        Object.keys(fields).forEach(function (key) {
          var column = ({ title:'title', description:'description', tags:'tags', cell_count:'cell_count', est_minutes:'est_minutes', file_url:'file_url' })[key];
          if (column) cachedRows[cachedIndex][column] = fields[key];
        });
        cachedRows[cachedIndex].updated_at = new Date().toISOString();
        lsSet(LS_CACHE, cachedRows);
      }
    }
    return true;
  }

  async function remove(id, key) {
    await request('rpc/repo_delete', { method: 'POST', body: { p_id: id, p_key: key } });
    lsSet(LS_CACHE, getCached().filter(function (row) { return String(row.id) !== String(id); }));
    delOwnKey(id);
    unlinkId(id);
    return true;
  }

  /* ---------- actualización automática (ligera) ---------- */
  var pollTimer = null, lastSig = '', visHandler = null, pollInFlight = false, queuedRefresh = false;
  function startPolling(cb, ms) {
    stopPolling();
    async function tick(force) {
      if (pollInFlight) { queuedRefresh = queuedRefresh || !!force; return; }
      pollInFlight = true;
      try {
        var rows = await list();
        var sig = JSON.stringify(rows);
        if (force || sig !== lastSig) { lastSig = sig; cb(rows, null); }
      } catch (e) {
        cb(null, e);
      } finally {
        pollInFlight = false;
        if (queuedRefresh) { queuedRefresh = false; tick(true); }
      }
    }
    // Render the last durable catalogue immediately; the network refresh below reconciles it.
    // This avoids a blank/loading screen on mobile links and during Supabase cold starts.
    var cachedRows = getCached();
    if (hasCachedCatalogue() && Array.isArray(cachedRows)) {
      lastSig = JSON.stringify(cachedRows);
      try { cb(cachedRows, null); } catch (e) {}
    }
    tick(true);
    pollTimer = setInterval(function () { if (!document.hidden) tick(false); }, ms || 30000);
    visHandler = function () { if (!document.hidden) tick(false); };
    document.addEventListener('visibilitychange', visHandler);
    return function refresh() { return tick(true); };
  }
  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (visHandler) { document.removeEventListener('visibilitychange', visHandler); visHandler = null; }
  }

  /* ---------- mensajes de error legibles ---------- */
  function friendlyError(e) {
    var m = (e && e.message) ? e.message : String(e);
    if (/forbidden/i.test(m))        return 'Not allowed (wrong key)';
    if (/not_found/i.test(m))        return 'Item no longer exists';
    if (/duplicate key|slug/i.test(m)) return 'That ID already exists';
    if (/too large/i.test(m))        return 'Content too large (max ~2 MB)';
    if (/invalid url/i.test(m))      return 'URL must start with http:// or https://';
    if (/failed to fetch|networkerror|timed out/i.test(m)) return 'No connection to the cloud';
    return m;
  }

  global.QuOLabNexusRepoSync = global.RepoSync = {
    list: list, getCached: getCached, getOne: getOne, getContent: getContent,
    create: create, update: update, remove: remove,
    ownKey: ownKey, hasOwnKey: hasOwnKey,
    getFounderKey: getFounderKey, setFounderKey: setFounderKey,
    clearFounderKey: clearFounderKey, verifyFounder: verifyFounder,
    getLinked: getLinked, link: link,
    startPolling: startPolling, stopPolling: stopPolling,
    friendlyError: friendlyError
  };
})(window);
