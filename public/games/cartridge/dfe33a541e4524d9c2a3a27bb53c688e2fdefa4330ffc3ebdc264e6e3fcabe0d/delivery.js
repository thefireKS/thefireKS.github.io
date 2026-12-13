/* Durable outbox. Committed IDs and receiver destinations survive page reloads. */
(() => {
  'use strict';
  const settings = {batchSize:128, retryMs:2000, timeoutMs:10000, maxBackoffMs:60000, maxRetryAfterMs:300000};
  const legacyEndpoint = new URL('/api/records', location.href).href;
  let endpoint = legacyEndpoint, configurationFailure = '', technicalLocalHttp = false;
  const loopback = host => ['127.0.0.1','localhost','[::1]','::1'].includes(host);
  function validEndpoint(value, allowSameOrigin = false) {
    if (value === '/api/records') return legacyEndpoint;
    const url = new URL(value);
    if ((url.protocol !== 'https:' && !(allowSameOrigin && url.origin === location.origin) && !(technicalLocalHttp && url.protocol === 'http:' && loopback(url.hostname))) || url.username || url.password || url.search || url.hash || url.pathname !== '/api/records') {
      throw new Error('Receiver must be an HTTPS /api/records endpoint without credentials or URL parameters');
    }
    return url.href;
  }
  try {
    const node = document.getElementById('research-delivery-config');
    if (node) {
      const config = JSON.parse(node.textContent);
      if (!config || typeof config.endpoint !== 'string') throw new Error('Invalid receiver configuration');
      technicalLocalHttp = config.technical_local_http === true && loopback(location.hostname);
      endpoint = validEndpoint(config.endpoint);
    }
  } catch (error) { configurationFailure = String(error); }
  let db, active = false, sending = false, callback = null, failure = configurationFailure, committed = 0, storageFailed = false;
  const backoff = new Map();
  const ready = new Promise((resolve, reject) => {
    const request = indexedDB.open('stalopxasine-research-v1', 2);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains('outbox') ? request.transaction.objectStore('outbox') : request.result.createObjectStore('outbox', {keyPath:'id'});
      if (!store.indexNames.contains('destination')) store.createIndex('destination', 'destination');
      // Version-1 rows were always destined for this origin, not a future configured receiver.
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return;
        if (!item.value.destination) item.update({...item.value, destination:legacyEndpoint});
        item.continue();
      };
    };
    request.onsuccess = () => { db = request.result; resolve(); };
    request.onerror = () => reject(request.error);
  });
  ready.catch(error => { storageFailed = true; failure = String(error); console.error('Research storage unavailable', error); });
  function transaction(mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('outbox', mode);
      work(tx.objectStore('outbox'));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
  }
  async function destinations() {
    await ready;
    return new Promise((resolve, reject) => {
      const result = [];
      const tx = db.transaction('outbox');
      const cursor = tx.objectStore('outbox').index('destination').openKeyCursor(null, 'nextunique');
      cursor.onsuccess = () => { const item = cursor.result; if(item){result.push(String(item.key));item.continue();} };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function rows(destination) {
    await ready;
    return new Promise((resolve, reject) => {
      const result = [];
      const tx = db.transaction('outbox');
      const cursor = tx.objectStore('outbox').index('destination').openCursor(IDBKeyRange.only(destination));
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (item && result.length < settings.batchSize) { result.push(item.value); item.continue(); }
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
    });
  }
  function retryAfter(response) {
    const value = response.headers.get('Retry-After');
    if (!value) return 0;
    const seconds = Number(value);
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
    return Number.isFinite(delay) ? Math.min(settings.maxRetryAfterMs, Math.max(0, delay)) : 0;
  }
  async function flush() {
    if (sending || configurationFailure) return;
    sending = true;
    try {
      const targets = await destinations();
      for (const target of backoff.keys()) if (!targets.includes(target)) backoff.delete(target);
      targets.sort((a,b) => Number(b === endpoint) - Number(a === endpoint));
      for (const destination of targets) {
        const state = backoff.get(destination);
        if (state && Date.now() < state.next) continue;
        let requestedDelay = 0;
        try {
          validEndpoint(destination, true);
          const records = await rows(destination);
          if (!records.length) continue;
          const wire = records.map(({destination:_, ...record}) => record);
          const response = await fetch(destination, {
            method:'POST', headers:{'Content-Type':'application/json'},
            body:JSON.stringify({schema:1,records:wire}), signal:AbortSignal.timeout(settings.timeoutMs),
            credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'
          });
          requestedDelay = retryAfter(response);
          if (!response.ok) throw new Error(`Receiver HTTP ${response.status}`);
          const result = await response.json();
          const sent = new Set(records.map(row => row.id));
          if (!Array.isArray(result.ack) || new Set(result.ack).size !== result.ack.length || result.ack.some(id => typeof id !== 'string' || !sent.has(id))) throw new Error('Invalid acknowledgement');
          await transaction('readwrite', store => result.ack.forEach(id => store.delete(id)));
          committed += result.ack.length;
          backoff.delete(destination);
        } catch (error) {
          const count = (state?.count || 0) + 1;
          const delay = Math.max(requestedDelay, Math.min(settings.maxBackoffMs, settings.retryMs * 2 ** Math.min(count, 6)));
          backoff.set(destination, {count, next:Date.now()+delay, failure:String(error)});
        }
      }
      failure = [...backoff.values()].map(item => item.failure).join('; ');
    } catch (error) { failure = String(error); }
    finally { sending = false; }
  }
  // Retrying persisted rows does not enable collection of any new gameplay records.
  setInterval(flush, settings.retryMs);
  ready.then(flush).catch(() => {});
  window.addEventListener('online', flush);
  function interrupted(reason) {
    if (active && callback) callback(reason);
    flush();
  }
  window.addEventListener('blur', () => interrupted('focus_lost'));
  window.addEventListener('pagehide', () => interrupted('page_hidden'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupted('tab_hidden'); });
  const client = crypto.randomUUID();
  window.ResearchDelivery = {
    configure(enabled, onInterrupt) {
      active = enabled;
      callback = enabled ? onInterrupt : null;
      if (enabled && configurationFailure && callback) queueMicrotask(() => callback?.('delivery_configuration_failed'));
    },
    async enqueue(stream, trial_id, json) {
      if (!active || configurationFailure) return false;
      const payload = JSON.parse(json);
      const record = {id:crypto.randomUUID(),client_id:client,stream,trial_id,payload,destination:endpoint};
      try {
        await ready;
        await transaction('readwrite', store => store.add(record));
        return true;
      } catch (error) {
        storageFailed = true;
        failure = String(error);
        if (callback) callback('delivery_storage_failed');
        console.error('Research record not durable', error);
        return false;
      }
    },
    flush,
    async status() {
      await ready;
      const pending = await new Promise((resolve, reject) => {
        const request = db.transaction('outbox').objectStore('outbox').count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return {pending,committed,failure,active,storageFailed,configurationFailed:!!configurationFailure};
    }
  };
})();
