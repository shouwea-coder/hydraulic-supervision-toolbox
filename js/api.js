/**
 * api.js — 多帳號協作後端適配層（支援本機模擬後端 /api/local 與雲端 GAS Web App）
 * 設計原則：前端程式碼不含任何真實案件機敏資料或寫死密碼。
 */
(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    MODE: 'ctb_backend_mode_v1',
    GAS_URL: 'ctb_gas_url_v1',
    ROLE: 'ctb_actor_role_v1',
    CACHE: 'ctb_offline_cache_v1',
    QUEUE: 'ctb_offline_queue_v1'
  };

  const state = {
    mode: 'local',
    gasUrl: '',
    passcode: '',
    role: '現場監造工程師 A',
    online: navigator.onLine
  };

  const assetCache = new Map();
  const assetInflight = new Map();
  const PLACEHOLDER_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#eef4f0"/><text x="160" y="96" text-anchor="middle" fill="#52665b" font-family="sans-serif" font-size="14">私有雲端圖資驗證載入中…</text><text x="160" y="118" text-anchor="middle" fill="#0f5132" font-family="sans-serif" font-size="11">GAS 門禁加密傳輸</text></svg>'
  );

  function isLocalHost() {
    const h = global.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '';
  }

  function loadSavedConfig() {
    const params = new URLSearchParams(global.location.search || '');
    const urlGas = (params.get('gas') || '').trim();
    const savedMode = localStorage.getItem(STORAGE_KEYS.MODE);
    if (urlGas && /^https:\/\/script\.google\.com\/macros\/s\//i.test(urlGas)) {
      state.mode = 'gas';
      state.gasUrl = urlGas;
      localStorage.setItem(STORAGE_KEYS.MODE, 'gas');
      localStorage.setItem(STORAGE_KEYS.GAS_URL, urlGas);
    } else {
      state.mode = savedMode || (isLocalHost() ? 'local' : 'gas');
      state.gasUrl = localStorage.getItem(STORAGE_KEYS.GAS_URL) || '';
    }
    state.role = localStorage.getItem(STORAGE_KEYS.ROLE) || '現場監造工程師 A';
    return { mode: state.mode, gasUrl: state.gasUrl, role: state.role, fromQuery: !!urlGas };
  }

  function saveConfig(mode, gasUrl, role) {
    state.mode = mode;
    state.gasUrl = (gasUrl || '').trim();
    if (role) state.role = role;
    localStorage.setItem(STORAGE_KEYS.MODE, state.mode);
    localStorage.setItem(STORAGE_KEYS.GAS_URL, state.gasUrl);
    localStorage.setItem(STORAGE_KEYS.ROLE, state.role);
  }

  function setRole(role) {
    state.role = role;
    localStorage.setItem(STORAGE_KEYS.ROLE, role);
  }

  function setPasscode(code) {
    state.passcode = code;
  }

  function clearSession() {
    state.passcode = '';
    assetCache.clear();
    assetInflight.clear();
    localStorage.removeItem(STORAGE_KEYS.CACHE);
  }

  function getCachedData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setCachedData(payload) {
    try {
      localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify(payload));
    } catch (err) {
      console.warn('無法寫入離線快取（可能超出儲存空間）:', err);
    }
  }

  function getQueue() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.QUEUE);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveQueue(list) {
    localStorage.setItem(STORAGE_KEYS.QUEUE, JSON.stringify(list));
  }

  function enqueueMutation(action, data) {
    const q = getQueue();
    q.push({
      id: 'Q-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      action,
      data,
      actor_role: state.role,
      queued_at: nowTimestamp()
    });
    saveQueue(q);
    return q.length;
  }

  function nowTimestamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  async function probeLocalServer() {
    if (!isLocalHost()) return { available: false };
    try {
      const res = await fetch('/api/local/info', { cache: 'no-store' });
      if (!res.ok) return { available: false };
      return await res.json();
    } catch (_) {
      return { available: false };
    }
  }

  async function requestApi(action, data = {}) {
    const endpoint = state.mode === 'local' ? '/api/local' : state.gasUrl;
    if (!endpoint) {
      throw new Error('請先輸入有效的雲端 Google Apps Script Web App 網址。');
    }

    const body = JSON.stringify({
      action,
      passcode: state.passcode,
      actor_role: state.role,
      data
    });

    const fetchOpts = state.mode === 'gas'
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body
        }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        };

    const res = await fetch(endpoint, fetchOpts);
    const json = await res.json().catch(() => ({ ok: false, error: '後端回傳格式無法解析' }));
    if (!res.ok || !json.ok) {
      const err = new Error(json.error || `連線失敗（HTTP ${res.status}）`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async function bootstrap() {
    const res = await requestApi('bootstrap', {});
    if (res.payload) setCachedData(res.payload);
    return res.payload;
  }

  async function mutate(action, data) {
    try {
      const res = await requestApi(action, data);
      if (res.payload) setCachedData(res.payload);
      return { synced: true, res };
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        throw err;
      }
      // 網路斷線時自動放入離線佇列
      const qLen = enqueueMutation(action, data);
      return { synced: false, queuedCount: qLen, error: err.message };
    }
  }

  async function flushQueue() {
    const q = getQueue();
    if (!q.length) return { flushed: 0, remaining: 0, payload: null };
    const remaining = [];
    let flushed = 0;
    let lastPayload = null;
    for (const item of q) {
      try {
        const res = await requestApi(item.action, item.data);
        if (res.payload) {
          lastPayload = res.payload;
          setCachedData(res.payload);
        }
        flushed += 1;
      } catch (err) {
        if (err.status === 401 || err.status === 403) throw err;
        remaining.push(item);
      }
    }
    saveQueue(remaining);
    return { flushed, remaining: remaining.length, payload: lastPayload };
  }

  /**
   * 現場照片自動壓縮：最長邊限制 1600px、JPEG 品質 0.80
   */
  function compressImageFile(file, maxSide = 1600, quality = 0.80) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('讀取圖片檔案失敗'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('圖片格式無法解碼'));
        img.onload = () => {
          let { width, height } = img;
          const origBytes = file.size;
          if (width > maxSide || height > maxSide) {
            if (width >= height) {
              height = Math.round((height * maxSide) / width);
              width = maxSide;
            } else {
              width = Math.round((width * maxSide) / height);
              height = maxSide;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const approxBytes = Math.round((dataUrl.length * 3) / 4);
          resolve({
            dataUrl,
            width,
            height,
            origKB: Math.round(origBytes / 1024),
            compressedKB: Math.round(approxBytes / 1024),
            filename: (file.name || 'photo.jpg').replace(/\.[^.]+$/, '') + '.jpg'
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function isGdriveUrl(url) {
    return typeof url === 'string' && url.startsWith('gdrive://');
  }

  function getCachedAsset(url) {
    if (!isGdriveUrl(url)) return url || '';
    return assetCache.get(url) || '';
  }

  async function resolveAssetUrl(url) {
    if (!url) return '';
    if (!isGdriveUrl(url)) return url;
    if (assetCache.has(url)) return assetCache.get(url);
    if (assetInflight.has(url)) return assetInflight.get(url);

    const fileId = url.slice('gdrive://'.length).trim();
    const p = requestApi('get_asset', { file_id: fileId })
      .then((res) => {
        if (res && res.data_url) {
          assetCache.set(url, res.data_url);
          return res.data_url;
        }
        return PLACEHOLDER_SVG;
      })
      .catch(() => PLACEHOLDER_SVG)
      .finally(() => {
        assetInflight.delete(url);
      });
    assetInflight.set(url, p);
    return p;
  }

  async function hydrateImages(rootEl) {
    if (!rootEl) return;
    const imgs = [...rootEl.querySelectorAll('img[data-gdrive]')];
    if (!imgs.length) return;
    const queue = imgs.slice();
    const concurrency = 3;
    async function worker() {
      while (queue.length) {
        const img = queue.shift();
        const ref = img.getAttribute('data-gdrive');
        if (!ref) continue;
        const resolved = await resolveAssetUrl(ref);
        if (resolved && img.isConnected) {
          img.src = resolved;
          img.removeAttribute('data-gdrive');
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  }

  async function uploadCompressedPhoto(compressed, tag = 'site') {
    try {
      const res = await requestApi('upload_photo', {
        filename: compressed.filename,
        tag,
        data_url: compressed.dataUrl
      });
      if (res.url && isGdriveUrl(res.url)) {
        assetCache.set(res.url, compressed.dataUrl);
      }
      return res.url;
    } catch (_) {
      // 離線或純前端暫存時直接使用壓縮後 DataURL
      return compressed.dataUrl;
    }
  }

  global.ToolboxAPI = {
    state,
    PLACEHOLDER_SVG,
    isLocalHost,
    isGdriveUrl,
    getCachedAsset,
    resolveAssetUrl,
    hydrateImages,
    loadSavedConfig,
    saveConfig,
    setRole,
    setPasscode,
    clearSession,
    getCachedData,
    setCachedData,
    getQueue,
    flushQueue,
    probeLocalServer,
    bootstrap,
    mutate,
    compressImageFile,
    uploadCompressedPhoto,
    nowTimestamp
  };
})(window);
