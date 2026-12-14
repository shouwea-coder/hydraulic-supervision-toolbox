/**
 * app.js — 水利工程監造工地工具箱主控應用（零機敏通用前端殼）
 * 包含：通行碼解鎖、多帳號切換、離線佇列、M1~M7 完整互動模組
 */
(function (global) {
  'use strict';

  const API = global.ToolboxAPI;
  const Calc = global.ToolboxCalc;
  const Export = global.ToolboxExport;

  const MODULES = [
    { id: 'overview', short: '總覽', title: '案件總覽＆設計基準卡', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
    { id: 'daily', short: '日報', title: '監造日報即時紀錄', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="14" y2="17"/></svg>' },
    { id: 'inspect', short: '抽查', title: '施工抽查＆材料檢試驗', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
    { id: 'defects', short: '缺失', title: '缺失追蹤閉環管理', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>' },
    { id: 'map', short: '圖台', title: '1:1000 套圖與標準圖庫', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>' },
    { id: 'calc', short: '計算', title: '水利現場四合一計算器', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="10" y2="11"/><line x1="14" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="10" y2="15"/><line x1="14" y1="15" x2="16" y2="15"/><line x1="8" y1="19" x2="16" y2="19"/></svg>' },
    { id: 'audit', short: '查核', title: '查核前快速彙整中心', icon: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' }
  ];

  const appState = {
    payload: null,
    activeTab: 'overview',
    // 各模組互動狀態
    boqQuery: '',
    boqSection: 'ALL',
    dailyQuery: '',
    inspectSubTab: 'checklists', // checklists | materials
    inspFilterCode: 'ALL',
    inspFilterResult: 'ALL',
    defectFilterStatus: 'ALL',
    defectFilterSource: 'ALL',
    mapSubTab: 'overlay', // overlay | sheets
    mapState: {
      scale: 0.72,
      tx: 12,
      ty: 12,
      pinMode: false,
      pinFilter: 'ALL',
      layers: {} // id -> { on, opacity, dx, dy }
    },
    calcSubTab: 'rebar', // rebar | concrete | anchor | elevation
    calcInputs: {
      rebar: { size: '#5', fy: 2800, fc: 210, spliceClass: 'B', exposure: 'water_soil', isTopBar: false },
      concrete: { volume_m3: 85, truck_cap: 6, waste_pct: 5, cylinders_per_set: 4, fc: 210 },
      anchor: { size: 'D19', totalCount: 120 },
      elevationM: null
    },
    lightboxScale: 1
  };

  /* ==================== 工具函式 ==================== */
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function imgSrcAttr(url) {
    if (API.isGdriveUrl(url)) {
      const cached = API.getCachedAsset(url);
      if (cached) return `src="${esc(cached)}"`;
      return `src="${esc(API.PLACEHOLDER_SVG)}" data-gdrive="${esc(url)}"`;
    }
    return `src="${esc(url || '')}"`;
  }

  function fmtMoney(n) {
    const num = Number(n);
    return isNaN(num) ? '—' : num.toLocaleString('zh-TW');
  }

  function todayStr() {
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function toast(msg, type = 'ok') {
    const box = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.remove(); }, 3400);
  }

  function openModal(title, htmlContent) {
    document.getElementById('modalTitle').textContent = title;
    const body = document.getElementById('modalBody');
    body.innerHTML = htmlContent;
    document.getElementById('modalOverlay').classList.remove('hidden');
    API.hydrateImages(body);
  }

  function closeModal() {
    document.getElementById('modalOverlay').classList.add('hidden');
    document.getElementById('modalBody').innerHTML = '';
  }

  function openLightbox(url, caption = '') {
    appState.lightboxScale = 1;
    const img = document.getElementById('lightboxImg');
    img.style.transform = 'scale(1)';
    document.getElementById('lightboxCaption').textContent = caption;
    document.getElementById('lightboxOverlay').classList.remove('hidden');
    if (API.isGdriveUrl(url)) {
      const cached = API.getCachedAsset(url);
      img.src = cached || API.PLACEHOLDER_SVG;
      if (!cached) {
        API.resolveAssetUrl(url).then((resolved) => {
          if (!document.getElementById('lightboxOverlay').classList.contains('hidden')) {
            img.src = resolved;
          }
        });
      }
    } else {
      img.src = url;
    }
  }

  function closeLightbox() {
    document.getElementById('lightboxOverlay').classList.add('hidden');
    document.getElementById('lightboxImg').src = '';
  }

  function openPrintPreview(docTitle, innerHtml) {
    document.getElementById('printDocTitle').textContent = docTitle;
    const prev = document.getElementById('printPaperPreview');
    const mount = document.getElementById('printMount');
    prev.innerHTML = innerHtml;
    mount.innerHTML = innerHtml;
    document.getElementById('printPreviewOverlay').classList.remove('hidden');
    API.hydrateImages(prev);
    API.hydrateImages(mount);
  }

  function closePrintPreview() {
    document.getElementById('printPreviewOverlay').classList.add('hidden');
  }

  function getOpenDefectCount() {
    if (!appState.payload || !appState.payload.defects) return 0;
    return appState.payload.defects.filter((d) => d.status !== '已結案').length;
  }

  function initMapLayersFromMeta() {
    const layers = (appState.payload && appState.payload.meta && appState.payload.meta.overlay_layers) || [];
    layers.forEach((l) => {
      if (!appState.mapState.layers[l.id]) {
        appState.mapState.layers[l.id] = {
          on: !!l.default_on,
          opacity: l.default_opacity != null ? l.default_opacity : 100,
          dx: 0,
          dy: 0
        };
      }
    });
  }

  /* ==================== 鎖定登入與初始化 ==================== */
  async function initLockScreen() {
    const cfg = API.loadSavedConfig();
    const modeSel = document.getElementById('backendMode');
    const gasGroup = document.getElementById('gasUrlGroup');
    const gasInput = document.getElementById('gasUrlInput');
    const roleSel = document.getElementById('loginRoleSelect');
    const banner = document.getElementById('serverStatusBanner');
    const hintBox = document.getElementById('localHintBox');
    const offlineBtn = document.getElementById('offlineResumeBtn');

    modeSel.value = cfg.mode;
    gasInput.value = cfg.gasUrl;
    if ([...roleSel.options].some((o) => o.value === cfg.role)) {
      roleSel.value = cfg.role;
    }

    const syncModeVisibility = () => {
      gasGroup.classList.toggle('hidden', modeSel.value !== 'gas');
    };
    modeSel.addEventListener('change', syncModeVisibility);
    syncModeVisibility();

    // 偵測本機預覽伺服器（若網址參數已指定雲端 GAS 網址，維持雲端模式）
    const probe = await API.probeLocalServer();
    if (cfg.fromQuery) {
      modeSel.value = 'gas';
      syncModeVisibility();
      banner.className = 'status-banner ok';
      banner.textContent = '已自動帶入專案雲端 GAS 網址！請選擇您的作業身分並輸入案件通行碼登入。';
    } else if (probe && probe.available) {
      banner.className = 'status-banner ok';
      banner.textContent = `已偵測本機多帳號協作模擬後端（${probe.mode_label || '本機試做模式'}），寫入將即時存檔並可跨分頁同步。`;
      if (probe.demo_hint) {
        hintBox.textContent = probe.demo_hint;
        hintBox.classList.remove('hidden');
      }
      if (Array.isArray(probe.roles) && probe.roles.length) {
        roleSel.innerHTML = probe.roles.map((r) => `<option value="${esc(r)}" ${r === cfg.role ? 'selected' : ''}>${esc(r)}</option>`).join('');
      }
    } else {
      modeSel.value = 'gas';
      syncModeVisibility();
      banner.className = 'status-banner info';
      banner.textContent = '目前為雲端 PWA 網頁模式：請貼上貴公司專案 Google Apps Script 網址並輸入通行碼解鎖。';
    }

    // 檢查是否有離線快取可續用
    const cached = API.getCachedData();
    if (cached && cached.meta) {
      offlineBtn.classList.remove('hidden');
      offlineBtn.addEventListener('click', () => {
        appState.payload = cached;
        API.setRole(roleSel.value);
        enterApp(true);
      });
    }

    document.getElementById('unlockForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const errBox = document.getElementById('loginErrorBox');
      errBox.classList.add('hidden');
      const btn = document.getElementById('unlockBtn');
      const mode = modeSel.value;
      const gasUrl = gasInput.value.trim();
      const passcode = document.getElementById('passcodeInput').value.trim();
      const role = roleSel.value;

      if (!passcode) {
        errBox.textContent = '請輸入案件通行碼。';
        errBox.classList.remove('hidden');
        return;
      }

      btn.disabled = true;
      btn.textContent = '驗證通行碼並載入資料中…';
      try {
        API.saveConfig(mode, gasUrl, role);
        API.setPasscode(passcode);
        const payload = await API.bootstrap();
        appState.payload = payload;
        enterApp(false);
        toast('驗證成功，已載入最新案件資料！', 'ok');
      } catch (err) {
        errBox.textContent = err.message || '驗證失敗，請確認通行碼與後端連線。';
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = '驗證通行碼並載入案件資料';
      }
    });
  }

  function enterApp(isOfflineMode) {
    document.getElementById('lockScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');

    const m = appState.payload.meta || {};
    document.getElementById('sidebarCompany').textContent = m.company_name || '工程監造團隊';
    document.getElementById('sidebarProject').textContent = m.project_name || '未命名案件';
    document.getElementById('topbarProjectBadge').textContent = `${m.project_code || ''} ${m.project_name || ''}`.trim();
    document.title = `${m.project_name || '工程監造'}｜工地工具箱`;

    // 同步身分選單
    const roles = (m.roles && m.roles.length) ? m.roles : ['計畫主持人／經理', '主任監造工程師', '現場監造工程師 A', '現場監造工程師 B'];
    const fillRoles = (sel) => {
      sel.innerHTML = roles.map((r) => `<option value="${esc(r)}" ${r === API.state.role ? 'selected' : ''}>${esc(r)}</option>`).join('');
    };
    const sideRole = document.getElementById('sidebarRoleSelect');
    const mobRole = document.getElementById('mobileRoleSelect');
    fillRoles(sideRole);
    fillRoles(mobRole);

    const onRoleChange = (val) => {
      API.setRole(val);
      sideRole.value = val;
      mobRole.value = val;
      toast(`已切換作業身分為「${val}」，後續紀錄將自動標記此身分。`, 'ok');
    };
    sideRole.onchange = () => onRoleChange(sideRole.value);
    mobRole.onchange = () => onRoleChange(mobRole.value);

    // 初始化高程計算器預設樁號（取中段）
    const stations = appState.payload.profile_stations || [];
    if (stations.length && appState.calcInputs.elevationM == null) {
      const mid = stations[Math.floor(stations.length / 2)];
      appState.calcInputs.elevationM = mid.m;
    }

    initMapLayersFromMeta();
    updateSyncStatusUi(isOfflineMode);
    renderNav();
    renderCurrentModule();
  }

  function updateSyncStatusUi(isOffline = false) {
    const qLen = API.getQueue().length;
    const qBtn = document.getElementById('queueSyncBtn');
    const qCnt = document.getElementById('queueCount');
    qCnt.textContent = String(qLen);
    qBtn.classList.toggle('hidden', qLen === 0);

    const dot = document.getElementById('syncDot');
    const sideStatus = document.getElementById('sidebarSyncStatus');
    if (isOffline) {
      dot.className = 'dot dot-warn';
      sideStatus.innerHTML = '<span class="dot dot-warn"></span><span>離線快取瀏覽中</span>';
    } else if (qLen > 0) {
      dot.className = 'dot dot-warn';
      sideStatus.innerHTML = `<span class="dot dot-warn"></span><span>尚有 ${qLen} 筆離線待同步</span>`;
    } else {
      dot.className = 'dot dot-ok';
      sideStatus.innerHTML = `<span class="dot dot-ok"></span><span>已連線同步（${API.state.mode === 'local' ? '本機協作' : '雲端試算表'}）</span>`;
    }
  }

  async function doSyncNow() {
    try {
      const qRes = await API.flushQueue();
      const payload = await API.bootstrap();
      appState.payload = payload;
      updateSyncStatusUi(false);
      renderNav();
      renderCurrentModule();
      if (qRes.flushed > 0) {
        toast(`已上傳 ${qRes.flushed} 筆離線暫存紀錄，並同步最新團隊資料！`, 'ok');
      } else {
        toast('已重新同步最新團隊紀錄。', 'ok');
      }
    } catch (err) {
      toast('同步失敗：' + err.message, 'danger');
    }
  }

  function doLogout() {
    API.clearSession();
    appState.payload = null;
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('lockScreen').classList.remove('hidden');
    document.getElementById('passcodeInput').value = '';
    toast('已鎖定並清除本機工作階段。', 'ok');
  }

  function renderNav() {
    const openDef = getOpenDefectCount();
    const sNav = document.getElementById('sidebarNav');
    const bNav = document.getElementById('bottomNav');

    sNav.innerHTML = MODULES.map((m) => `
      <button type="button" class="nav-item ${appState.activeTab === m.id ? 'active' : ''}" data-tab="${m.id}">
        ${m.icon}
        <span>${m.title.split('＆')[0]}</span>
        ${m.id === 'defects' && openDef > 0 ? `<span class="nav-badge">${openDef}</span>` : ''}
      </button>
    `).join('');

    bNav.innerHTML = MODULES.map((m) => `
      <button type="button" class="bnav-btn ${appState.activeTab === m.id ? 'active' : ''}" data-tab="${m.id}">
        ${m.icon}
        <span>${m.short}</span>
        ${m.id === 'defects' && openDef > 0 ? `<span class="bnav-badge">${openDef}</span>` : ''}
      </button>
    `).join('');

    const bindSwitch = (root) => {
      root.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
      });
    };
    bindSwitch(sNav);
    bindSwitch(bNav);
  }

  function switchTab(tabId) {
    appState.activeTab = tabId;
    const mod = MODULES.find((m) => m.id === tabId) || MODULES[0];
    document.getElementById('pageTitle').textContent = mod.title;
    renderNav();
    renderCurrentModule();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderCurrentModule() {
    const main = document.getElementById('mainContent');
    if (!appState.payload) return;
    switch (appState.activeTab) {
      case 'overview': renderM1Overview(main); break;
      case 'daily': renderM2Daily(main); break;
      case 'inspect': renderM3Inspect(main); break;
      case 'defects': renderM4Defects(main); break;
      case 'map': renderM5Map(main); break;
      case 'calc': renderM6Calc(main); break;
      case 'audit': renderM7Audit(main); break;
      default: renderM1Overview(main);
    }
    API.hydrateImages(main);
  }

  /* ==================== M1 案件總覽＆設計基準卡 ==================== */
  function renderM1Overview(container) {
    const p = appState.payload;
    const m = p.meta || {};
    const ds = m.design_standards || {};
    const diffPct = +((Number(m.actual_progress_pct) || 0) - (Number(m.planned_progress_pct) || 0)).toFixed(2);
    const openDef = getOpenDefectCount();
    const holdCount = (p.inspections || []).filter((i) => i.is_hold_point).length;

    // 計算 BOQ 篩選
    const sections = ['ALL', ...new Set((p.boq_items || []).map((b) => b.section).filter(Boolean))];
    const q = appState.boqQuery.trim().toLowerCase();
    const filteredBoq = (p.boq_items || []).filter((b) => {
      if (appState.boqSection !== 'ALL' && b.section !== appState.boqSection) return false;
      if (q && !`${b.item_no} ${b.name} ${b.section}`.toLowerCase().includes(q)) return false;
      return true;
    });

    // 通訊錄分組
    const contactGroups = {};
    (m.contacts || []).forEach((c) => {
      if (!contactGroups[c.org]) contactGroups[c.org] = [];
      contactGroups[c.org].push(c);
    });

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">施工進度（基準 ${esc(m.audit_snapshot_date || '')}）</div>
          <div class="kpi-value">${m.actual_progress_pct}%</div>
          <div class="kpi-sub">預定 ${m.planned_progress_pct}% ｜ <span class="${diffPct >= 0 ? 'text-ok fw-bold' : 'text-danger fw-bold'}">${diffPct >= 0 ? '超前 +' : '落後 '}${diffPct}%</span></div>
          <div class="progress-bar"><div class="progress-fill" style="width:${Math.min(100, m.actual_progress_pct || 0)}%"></div></div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">契約金額／估驗計價</div>
          <div class="kpi-value">${fmtMoney(Math.round((m.contract_amount || 0) / 10000))} 萬</div>
          <div class="kpi-sub">估驗 ${m.billed_progress_pct}%（${fmtMoney(m.billed_amount)} 元）</div>
        </div>
        <div class="kpi-card clickable" id="kpiGoInspect">
          <div class="kpi-label">施工抽查與檢驗停留點</div>
          <div class="kpi-value">${(p.inspections || []).length} 次</div>
          <div class="kpi-sub">含 ★ 停留點 ${holdCount} 次 ｜ 材料檢試驗 ${(p.material_tests || []).length} 筆</div>
        </div>
        <div class="kpi-card ${openDef > 0 ? 'danger' : ''} clickable" id="kpiGoDefects">
          <div class="kpi-label">缺失追蹤閉環狀態</div>
          <div class="kpi-value">${openDef} 件待結</div>
          <div class="kpi-sub">總計 ${(p.defects || []).length} 件（已結案 ${(p.defects || []).length - openDef} 件）</div>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">📐 設計基準卡（設計案直接承接至監造）</h3>
            <span class="badge badge-info">設計案 ${esc(m.design_code || '')}</span>
          </div>
          <div class="baseline-grid">
            <div class="baseline-item">
              <div class="bl-label">防洪保護標準</div>
              <div class="bl-val">${esc(ds.flood_return_period || '—')}</div>
            </div>
            <div class="baseline-item">
              <div class="bl-label">堤頂高程原則</div>
              <div class="bl-val">${esc(ds.crest_rule || '—')}</div>
            </div>
            <div class="baseline-item highlight">
              <div class="bl-label">⚠️ 水土接觸面保護層紅線</div>
              <div class="bl-val">${esc(ds.cover_spec || '—')}</div>
            </div>
            <div class="baseline-item">
              <div class="bl-label">鋼筋與單元施作規定</div>
              <div class="bl-val">${esc(ds.rebar_spec || '—')}<br><span class="text-muted" style="font-size:12px">${esc(ds.unit_rule || '')}</span></div>
            </div>
          </div>

          <h4 style="margin:14px 0 8px;font-size:13.5px;color:var(--primary)">主要工程項目與標準圖快連（點擊圖號直接檢視原圖）</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>構造物與區段</th><th>設計數量</th><th>對應圖號</th></tr></thead>
              <tbody>
                ${(ds.major_works || []).map((w) => `
                  <tr>
                    <td>${esc(w.name)}</td>
                    <td class="mono fw-bold">${esc(w.qty)}</td>
                    <td><button type="button" class="btn btn-sm btn-outline jump-sheet-btn" data-ref="${esc(w.ref)}">${esc(w.ref)}</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🚨 現場施工紅線與核定文號</h3>
            <span class="badge badge-neutral">${esc(m.contract_no || '')}</span>
          </div>
          <ul class="redline-list mb-12">
            ${(ds.redlines || []).map((r) => `<li>${esc(r)}</li>`).join('')}
          </ul>

          <h4 style="margin:12px 0 8px;font-size:13.5px;color:var(--primary)">重要計畫書圖核定文號</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>計畫／書圖</th><th>核定日</th><th>核定文號</th></tr></thead>
              <tbody>
                ${(m.approvals || []).map((a) => `
                  <tr>
                    <td>${esc(a.item)}</td>
                    <td class="mono">${esc(a.date)}</td>
                    <td class="mono">${esc(a.doc_no)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">📞 專案通訊錄（一鍵撥號）</h3>
          <span class="text-muted" style="font-size:12px">開工 ${esc(m.start_date)} ／ 預定竣工 ${esc(m.planned_end_date)} ／ 實際竣工 ${esc(m.actual_end_date)}</span>
        </div>
        <div class="grid-3">
          ${Object.entries(contactGroups).map(([org, list]) => `
            <div>
              <div class="fw-bold mb-8" style="color:var(--primary);font-size:13px">${esc(org)}</div>
              <div style="display:flex;flex-direction:column;gap:7px">
                ${list.map((c) => `
                  <div class="contact-card">
                    <div>
                      <div class="contact-name">${esc(c.name)}</div>
                      <div class="contact-role">${esc(c.role)}</div>
                    </div>
                    ${c.phone ? `<a class="btn btn-sm btn-outline mono" href="tel:${esc(c.phone.replace(/#/g, ','))}">📞 ${esc(c.phone)}</a>` : '<span class="badge badge-neutral">無電話</span>'}
                  </div>
                `).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">📋 PCCES 契約詳細價目表快查（共 ${(p.boq_items || []).length} 項）</h3>
          </div>
          <div class="filter-bar">
            <input type="search" id="boqSearchInput" value="${esc(appState.boqQuery)}" placeholder="搜尋工項名稱或項次（例：護岸、混凝土、錨栓）" style="flex:1;min-width:180px">
            <select id="boqSectionSelect">
              ${sections.map((s) => `<option value="${esc(s)}" ${s === appState.boqSection ? 'selected' : ''}>${s === 'ALL' ? '全部章節' : esc(s)}</option>`).join('')}
            </select>
          </div>
          <div class="table-wrap" style="max-height:340px;overflow-y:auto">
            <table class="data-table">
              <thead><tr><th>項次</th><th>工項名稱</th><th>單位</th><th class="text-right">數量</th><th class="text-right">單價</th><th class="text-right">複價</th></tr></thead>
              <tbody>
                ${filteredBoq.map((b) => `
                  <tr class="${b.is_section ? 'section-row' : ''}">
                    <td class="mono">${esc(b.item_no)}</td>
                    <td>${esc(b.name)}</td>
                    <td>${esc(b.unit)}</td>
                    <td class="text-right mono">${b.qty != null ? fmtMoney(b.qty) : ''}</td>
                    <td class="text-right mono">${b.unit_price != null ? fmtMoney(b.unit_price) : ''}</td>
                    <td class="text-right mono fw-bold">${b.amount != null ? fmtMoney(b.amount) : ''}</td>
                  </tr>
                `).join('') || '<tr><td colspan="6" class="text-center text-muted">查無符合工項</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🔄 團隊多人即時協作動態</h3>
            <span class="badge badge-ok">最新 ${Math.min(10, (p.sync_logs || []).length)} 筆</span>
          </div>
          <div class="table-wrap" style="max-height:390px;overflow-y:auto">
            <table class="data-table">
              <thead><tr><th>時間</th><th>作業身分</th><th>模組／動作</th><th>摘要</th></tr></thead>
              <tbody>
                ${[...(p.sync_logs || [])].reverse().slice(0, 12).map((l) => `
                  <tr>
                    <td class="mono" style="font-size:12px;white-space:nowrap">${esc(l.timestamp)}</td>
                    <td><span class="badge badge-info">${esc(l.actor_role)}</span></td>
                    <td style="white-space:nowrap">${esc(l.module)}・${esc(l.action)}</td>
                    <td>${esc(l.summary)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    document.getElementById('kpiGoInspect').addEventListener('click', () => switchTab('inspect'));
    document.getElementById('kpiGoDefects').addEventListener('click', () => switchTab('defects'));

    document.getElementById('boqSearchInput').addEventListener('input', (e) => {
      appState.boqQuery = e.target.value;
      renderM1Overview(container);
      const inp = document.getElementById('boqSearchInput');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });
    document.getElementById('boqSectionSelect').addEventListener('change', (e) => {
      appState.boqSection = e.target.value;
      renderM1Overview(container);
    });

    container.querySelectorAll('.jump-sheet-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const refCode = btn.dataset.ref.replace(/^圖\s*/, '').trim();
        const found = (m.ref_drawings || []).find((d) => d.code === refCode);
        if (found) {
          openLightbox(found.url, `${found.code}｜${found.title}`);
        } else {
          appState.mapSubTab = 'sheets';
          switchTab('map');
        }
      });
    });
  }

  /* ==================== M2 監造日報 ==================== */
  function renderM2Daily(container) {
    const logs = [...(appState.payload.daily_logs || [])].sort((a, b) => String(b.record_date).localeCompare(String(a.record_date)));
    const q = appState.dailyQuery.trim().toLowerCase();
    const filtered = q ? logs.filter((d) => JSON.stringify(d).toLowerCase().includes(q)) : logs;

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📝 監造日報清單（共 ${logs.length} 筆）</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="search" id="dailySearchInput" value="${esc(appState.dailyQuery)}" placeholder="搜尋日期、樁號、工項摘要…" style="padding:7px 10px;border:1px solid var(--border-strong);border-radius:8px;font-size:13px">
            <button type="button" class="btn btn-primary" id="newDailyBtn">＋ 新增監造日報</button>
          </div>
        </div>
        <p class="text-muted" style="margin:0;font-size:12.5px">手機現場填寫日報並上傳照片時，系統將自動壓縮至長邊 1600px JPEG，省流量且即時同步至團隊共享紀錄。</p>
      </div>

      ${filtered.map((d) => {
        const totalWorkers = (d.workers || []).reduce((s, w) => s + (Number(w.count) || 0), 0);
        return `
          <article class="card">
            <div class="card-header">
              <div>
                <span class="badge badge-ok mono">${esc(d.record_date)}</span>
                <strong style="margin-left:8px;font-size:15px">${esc(d.station_range || '工區全線')}</strong>
                <span class="badge badge-neutral" style="margin-left:6px">上午 ${esc(d.weather_am)} ／ 下午 ${esc(d.weather_pm)}</span>
              </div>
              <div style="display:flex;gap:6px;align-items:center">
                <span class="badge badge-info">出工 ${totalWorkers} 人</span>
                <button type="button" class="btn btn-sm btn-outline print-daily-btn" data-id="${esc(d.id)}">🖨️ A4 日報</button>
              </div>
            </div>

            <div class="grid-2" style="gap:12px">
              <div>
                <div class="text-muted" style="font-size:12px;font-weight:700">當日施工進度與監造要點</div>
                <div style="white-space:pre-line;margin-top:3px">${esc(d.work_summary)}</div>
                ${d.issues ? `<div class="mt-8" style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:7px 10px;font-size:13px"><strong>⚠️ 問題與協調：</strong>${esc(d.issues)}</div>` : ''}
              </div>
              <div>
                <div class="text-muted" style="font-size:12px;font-weight:700">出工明細與主要機具</div>
                <div class="mt-8" style="display:flex;gap:6px;flex-wrap:wrap">
                  ${(d.workers || []).map((w) => `<span class="badge badge-neutral">${esc(w.trade)} ${w.count} 人</span>`).join('')}
                </div>
                <div class="mt-8" style="font-size:13px"><strong>機具：</strong>${esc(d.machines || '無')}</div>
                <div class="mt-8" style="font-size:13px"><strong>明日預定：</strong>${esc(d.tomorrow_plan || '—')}</div>
              </div>
            </div>

            ${(d.photos && d.photos.length) ? `
              <div class="photo-strip mt-12">
                ${d.photos.map((ph) => `
                  <div class="photo-thumb" data-photo-url="${esc(ph.url)}" data-photo-cap="${esc(ph.caption || d.record_date)}">
                    <img ${imgSrcAttr(ph.url)} alt="${esc(ph.caption || '現場照片')}">
                    <div class="thumb-cap">${esc(ph.caption || '現場照片')}</div>
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <div class="mt-12 text-muted" style="font-size:11.5px;border-top:1px solid var(--border);padding-top:7px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
              <span>編號：${esc(d.id)} ｜ 建檔：${esc(d.created_by || '')} ｜ 最後維護：${esc(d.updated_by || '')}</span>
              <span class="mono">更新時間：${esc(d.updated_at || '')}</span>
            </div>
          </article>
        `;
      }).join('') || '<div class="card text-center text-muted">查無符合條件之監造日報。</div>'}
    `;

    document.getElementById('dailySearchInput').addEventListener('input', (e) => {
      appState.dailyQuery = e.target.value;
      renderM2Daily(container);
      const inp = document.getElementById('dailySearchInput');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });

    document.getElementById('newDailyBtn').addEventListener('click', openNewDailyModal);

    container.querySelectorAll('.print-daily-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = logs.find((x) => x.id === btn.dataset.id);
        if (found) openPrintPreview(`監造日報表｜${found.record_date}`, Export.buildDailyLogPrintHtml(appState.payload, found));
      });
    });

    container.querySelectorAll('.photo-thumb').forEach((el) => {
      el.addEventListener('click', () => openLightbox(el.dataset.photoUrl, el.dataset.photoCap));
    });
  }

  function openNewDailyModal() {
    let uploadedPhotos = [];
    openModal('新增監造日報（即時同步團隊）', `
      <form id="dailyForm">
        <div class="form-row-3">
          <div class="form-group"><label>日期</label><input type="date" id="dlDate" value="${todayStr()}" required></div>
          <div class="form-group"><label>上午天候</label><select id="dlAm"><option>晴</option><option>多雲</option><option>陰</option><option>陣雨</option><option>雨</option></select></div>
          <div class="form-group"><label>下午天候</label><select id="dlPm"><option>晴</option><option>多雲</option><option>陰</option><option>陣雨</option><option>雨</option></select></div>
        </div>
        <div class="form-row-2">
          <div class="form-group"><label>施工樁號區間</label><input type="text" id="dlStation" placeholder="例：2K+160~2K+240 左岸護岸" required></div>
          <div class="form-group"><label>主要施工機具</label><input type="text" id="dlMachines" placeholder="例：履帶式挖土機 1 台、振動棒 2 組"></div>
        </div>
        <div class="form-group">
          <label>出工工種與人數（格式：工種:人數，逗號分隔）</label>
          <input type="text" id="dlWorkers" value="鋼筋工:4, 模板工:4, 雜工:3, 品管/職安:1">
        </div>
        <div class="form-group"><label>當日施工進度與監造要點</label><textarea id="dlSummary" rows="3" placeholder="條列今日主要施作位置、工項與監造抽查重點…" required></textarea></div>
        <div class="form-row-2">
          <div class="form-group"><label>工地問題與待協調事項</label><textarea id="dlIssues" rows="2" placeholder="若無異常可留空"></textarea></div>
          <div class="form-group"><label>明日預定作業</label><textarea id="dlTomorrow" rows="2" placeholder="例：續辦坡面模板組立與灌漿前停留點抽查"></textarea></div>
        </div>
        <div class="form-group">
          <label>現場照片上傳（自動等比壓縮至長邊 1600px JPEG）</label>
          <input type="file" id="dlPhotoFile" accept="image/*" multiple>
          <div id="dlPhotoStatus" class="help-text">支援手機拍照直傳，壓縮後自動歸檔。</div>
          <div id="dlPhotoPreview" class="photo-strip"></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
          <button type="button" class="btn btn-outline" id="cancelDailyBtn">取消</button>
          <button type="submit" class="btn btn-primary" id="saveDailyBtn">存檔並同步團隊（身分：${esc(API.state.role)}）</button>
        </div>
      </form>
    `);

    document.getElementById('cancelDailyBtn').addEventListener('click', closeModal);
    document.getElementById('dlPhotoFile').addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      const st = document.getElementById('dlPhotoStatus');
      const prev = document.getElementById('dlPhotoPreview');
      for (const f of files) {
        st.textContent = `正在壓縮並上傳 ${f.name}…`;
        try {
          const comp = await API.compressImageFile(f);
          const url = await API.uploadCompressedPhoto(comp, 'daily');
          uploadedPhotos.push({ url, caption: `${f.name.replace(/\.[^.]+$/, '')}（壓縮 ${comp.origKB}KB → ${comp.compressedKB}KB）` });
          st.textContent = `已完成壓縮：${comp.origKB} KB → ${comp.compressedKB} KB（${comp.width}×${comp.height}）`;
          prev.innerHTML = uploadedPhotos.map((ph) => `<div class="photo-thumb"><img ${imgSrcAttr(ph.url)}><div class="thumb-cap">${esc(ph.caption)}</div></div>`).join('');
        } catch (err) {
          st.textContent = '圖片處理失敗：' + err.message;
        }
      }
    });

    document.getElementById('dailyForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const workersRaw = document.getElementById('dlWorkers').value;
      const workers = workersRaw.split(/[,，]/).map((pair) => {
        const [trade, cnt] = pair.split(/[:：]/).map((s) => s.trim());
        return trade ? { trade, count: Math.max(0, parseInt(cnt, 10) || 0) } : null;
      }).filter(Boolean);

      const dateVal = document.getElementById('dlDate').value;
      const record = {
        id: 'DL-' + dateVal.replace(/-/g, '') + '-' + String(Date.now()).slice(-3),
        record_date: dateVal,
        weather_am: document.getElementById('dlAm').value,
        weather_pm: document.getElementById('dlPm').value,
        workers,
        machines: document.getElementById('dlMachines').value.trim(),
        station_range: document.getElementById('dlStation').value.trim(),
        work_summary: document.getElementById('dlSummary').value.trim(),
        issues: document.getElementById('dlIssues').value.trim(),
        tomorrow_plan: document.getElementById('dlTomorrow').value.trim(),
        photos: uploadedPhotos,
        created_by: API.state.role,
        updated_by: API.state.role,
        updated_at: API.nowTimestamp()
      };

      const btn = document.getElementById('saveDailyBtn');
      btn.disabled = true;
      const out = await API.mutate('save_daily_log', record);
      if (out.synced && out.res.payload) {
        appState.payload = out.res.payload;
        toast('監造日報已存檔並同步！', 'ok');
      } else {
        appState.payload.daily_logs.unshift(record);
        API.setCachedData(appState.payload);
        toast(`目前離線：已暫存至待同步佇列（共 ${out.queuedCount} 筆）`, 'warn');
      }
      updateSyncStatusUi(!out.synced);
      closeModal();
      renderCurrentModule();
    });
  }

  /* ==================== M3 施工抽查與材料送審／檢試驗 ==================== */
  function renderM3Inspect(container) {
    const p = appState.payload;
    const tpls = p.checklist_templates || [];
    const insps = p.inspections || [];
    const matsBench = p.material_benchmarks || [];
    const matTests = p.material_tests || [];

    const countByCode = {};
    insps.forEach((r) => { countByCode[r.form_code] = (countByCode[r.form_code] || 0) + 1; });

    const filteredInsps = [...insps].reverse().filter((r) => {
      if (appState.inspFilterCode !== 'ALL' && r.form_code !== appState.inspFilterCode) return false;
      if (appState.inspFilterResult !== 'ALL' && r.overall_result !== appState.inspFilterResult) return false;
      return true;
    });

    container.innerHTML = `
      <div class="subtabs">
        <button type="button" class="subtab-btn ${appState.inspectSubTab === 'checklists' ? 'active' : ''}" data-sub="checklists">
          施工抽查（${tpls.length} 類表單／${insps.length} 筆紀錄）
        </button>
        <button type="button" class="subtab-btn ${appState.inspectSubTab === 'materials' ? 'active' : ''}" data-sub="materials">
          材料送審＆檢試驗台帳（${matsBench.length} 項基準／${matTests.length} 筆紀錄）
        </button>
      </div>

      ${appState.inspectSubTab === 'checklists' ? `
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">✅ 選擇施工抽查表立即現場填寫（含 ★ 檢驗停留點與手寫簽名）</h3>
            <span class="badge badge-warn">有任一項「× 不合格」可一鍵同步開立 M4 缺失單</span>
          </div>
          <div class="tpl-grid">
            ${tpls.map((t) => {
              const holds = (t.items || []).filter((i) => i.hold).length;
              return `
                <button type="button" class="tpl-card open-tpl-btn" data-code="${esc(t.code)}">
                  <div class="tpl-code">${esc(t.code)} ・ ${esc(t.ref)}</div>
                  <div class="tpl-name">${esc(t.name)}</div>
                  <div class="tpl-meta">
                    <span>已抽查 <strong>${countByCode[t.code] || 0}</strong> 次</span>
                    <span>★停留點 ${holds}</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">📑 歷史施工抽查台帳（${filteredInsps.length} 筆）</h3>
            <div class="filter-bar" style="margin-bottom:0">
              <select id="inspCodeFilter">
                <option value="ALL">全部表單類別</option>
                ${tpls.map((t) => `<option value="${esc(t.code)}" ${appState.inspFilterCode === t.code ? 'selected' : ''}>${esc(t.code)} ${esc(t.name)}</option>`).join('')}
              </select>
              <select id="inspResFilter">
                <option value="ALL" ${appState.inspFilterResult === 'ALL' ? 'selected' : ''}>全部判定</option>
                <option value="合格" ${appState.inspFilterResult === '合格' ? 'selected' : ''}>僅合格</option>
                <option value="不合格" ${appState.inspFilterResult === '不合格' ? 'selected' : ''}>僅不合格</option>
              </select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>抽查編號</th><th>日期</th><th>表單</th><th>施工位置／樁號</th><th>判定</th><th>備註／連動缺失</th><th>操作</th></tr>
              </thead>
              <tbody>
                ${filteredInsps.map((r) => `
                  <tr>
                    <td class="mono fw-bold">${esc(r.id)}</td>
                    <td class="mono" style="white-space:nowrap">${esc(r.inspect_date)}</td>
                    <td>
                      <span class="badge badge-neutral mono">${esc(r.form_code)}</span>
                      ${r.is_hold_point ? '<span class="badge badge-hold">★停留點</span>' : ''}
                      <div style="font-size:12px;margin-top:2px">${esc(r.form_name)}</div>
                    </td>
                    <td>${esc(r.station_location)}</td>
                    <td>
                      <span class="badge ${r.overall_result === '合格' ? 'badge-ok' : 'badge-danger'}">${esc(r.overall_result)}</span>
                      <div class="text-muted mono" style="font-size:11px">○${r.pass_count} ×${r.fail_count}</div>
                    </td>
                    <td style="font-size:12.5px">
                      ${esc(r.note || '')}
                      ${r.linked_defect_id ? `<div><span class="badge badge-danger">連動 ${esc(r.linked_defect_id)}</span></div>` : ''}
                    </td>
                    <td style="white-space:nowrap">
                      <button type="button" class="btn btn-sm btn-outline print-insp-btn" data-id="${esc(r.id)}">🖨️ 抽查表</button>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="7" class="text-center text-muted">無符合篩選之抽查紀錄</td></tr>'}
              </tbody>
            </table>
          </div>
        </section>
      ` : `
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">🧪 契約材料送審與檢試驗頻率基準（共 ${matsBench.length} 項）</h3>
            <button type="button" class="btn btn-primary" id="newMatTestBtn">＋ 登錄進場／抽試驗紀錄</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>契約項次</th><th>材料名稱</th><th>契約量</th><th>送審</th><th>已抽驗次數</th><th>頻率與規範要點</th></tr></thead>
              <tbody>
                ${matsBench.map((b) => {
                  const hits = matTests.filter((t) => t.mat_id === b.id || t.contract_item === b.contract_item);
                  return `
                    <tr>
                      <td class="mono">${esc(b.contract_item)}</td>
                      <td class="fw-bold">${esc(b.name)}</td>
                      <td class="mono">${fmtMoney(b.contract_qty)} ${esc(b.unit)}</td>
                      <td>${b.submitted ? '<span class="badge badge-ok">已送審</span>' : '<span class="badge badge-warn">待送審</span>'}</td>
                      <td class="mono fw-bold">${hits.length} 筆</td>
                      <td style="font-size:12.5px"><strong>${esc(b.freq_rule)}</strong><br><span class="text-muted">${esc(b.spec)}</span></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">📂 材料檢試驗執行台帳（共 ${matTests.length} 筆）</h3>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>編號</th><th>材料項目</th><th>進場／抽驗日</th><th>數量／組數</th><th>判定</th><th>歸檔號／會驗</th><th>照片</th></tr></thead>
              <tbody>
                ${[...matTests].reverse().map((t) => `
                  <tr>
                    <td class="mono fw-bold">${esc(t.id)}</td>
                    <td>${esc(t.material_name)}<div class="text-muted" style="font-size:12px">${esc(t.note || '')}</div></td>
                    <td class="mono" style="font-size:12px">進：${esc(t.delivery_date)}<br>驗：${esc(t.sample_date)}</td>
                    <td class="mono">${t.batch_qty ? `${t.batch_qty} ${esc(t.unit)}` : '廠驗／出廠'}<br>${esc(t.sample_qty)} ${esc(t.sample_unit)}</td>
                    <td><span class="badge ${t.result === '合格' ? 'badge-ok' : 'badge-danger'}">${esc(t.result)}</span></td>
                    <td style="font-size:12px"><span class="mono fw-bold">${esc(t.archive_no)}</span><br>${esc(t.witnesses || '')}</td>
                    <td>${t.photo ? `<button type="button" class="btn btn-sm btn-outline view-photo-btn" data-url="${esc(t.photo)}" data-cap="${esc(t.id + ' ' + t.material_name)}">看照</button>` : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      `}
    `;

    container.querySelectorAll('.subtab-btn').forEach((b) => {
      b.addEventListener('click', () => {
        appState.inspectSubTab = b.dataset.sub;
        renderM3Inspect(container);
      });
    });

    if (appState.inspectSubTab === 'checklists') {
      container.querySelectorAll('.open-tpl-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tpl = tpls.find((t) => t.code === btn.dataset.code);
          if (tpl) openInspectionFormModal(tpl);
        });
      });
      document.getElementById('inspCodeFilter').addEventListener('change', (e) => {
        appState.inspFilterCode = e.target.value;
        renderM3Inspect(container);
      });
      document.getElementById('inspResFilter').addEventListener('change', (e) => {
        appState.inspFilterResult = e.target.value;
        renderM3Inspect(container);
      });
      container.querySelectorAll('.print-insp-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = insps.find((r) => r.id === btn.dataset.id);
          if (found) openPrintPreview(`施工抽查表｜${found.id}`, Export.buildInspectionPrintHtml(appState.payload, found));
        });
      });
    } else {
      document.getElementById('newMatTestBtn').addEventListener('click', openNewMatTestModal);
      container.querySelectorAll('.view-photo-btn').forEach((btn) => {
        btn.addEventListener('click', () => openLightbox(btn.dataset.url, btn.dataset.cap));
      });
    }
  }

  function openInspectionFormModal(tpl) {
    const itemsState = (tpl.items || []).map((it) => ({
      no: it.no,
      stage: it.stage,
      hold: !!it.hold,
      title: it.title,
      std: it.std,
      result: 'O',
      actual: '現場實測符合標準'
    }));
    let uploadedPhotoUrl = '';

    openModal(`填寫施工抽查表：${tpl.code} ${tpl.name}（${tpl.ref}）`, `
      <form id="inspForm">
        <div class="form-row-3">
          <div class="form-group"><label>抽查日期</label><input type="date" id="inDate" value="${todayStr()}" required></div>
          <div class="form-group"><label>施工階段</label><select id="inStage"><option>施工前</option><option selected>施工中</option><option>施工後</option></select></div>
          <div class="form-group"><label>抽查樁號／位置</label><input type="text" id="inLoc" placeholder="例：左岸 2K+220~2K+240 坡面" required></div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin:8px 0">
          <strong style="font-size:13.5px">抽查細項（★ 為檢驗停留點）</strong>
          <button type="button" class="btn btn-sm btn-outline" id="allPassBtn">一鍵全部設為 ○ 合格</button>
        </div>
        <div id="checkItemsList"></div>

        <div id="autoDefectBox" class="hidden" style="background:#fef2f2;border:1.5px solid #ef4444;border-radius:10px;padding:12px;margin:10px 0">
          <label style="display:flex;align-items:center;gap:8px;font-weight:700;color:#991b1b;cursor:pointer">
            <input type="checkbox" id="autoCreateDefect" checked style="width:18px;height:18px">
            ⚡ 偵測到「× 不合格」細項！存檔時同步於 M4 自動開立缺失追蹤單
          </label>
          <div class="form-row-2 mt-8">
            <div class="form-group" style="margin-bottom:0"><label>限期改善日期</label><input type="date" id="autoDefDue" value="${todayStr()}"></div>
            <div class="form-group" style="margin-bottom:0"><label>缺失嚴重度</label><select id="autoDefSev"><option>一般</option><option>重大</option></select></div>
          </div>
        </div>

        <div class="form-row-2 mt-12">
          <div class="form-group"><label>綜合備註</label><textarea id="inNote" rows="2" placeholder="記錄現場實測尺寸或提醒事項…"></textarea></div>
          <div class="form-group">
            <label>現場抽查照片（自動壓縮）</label>
            <input type="file" id="inPhotoFile" accept="image/*">
            <div id="inPhotoHint" class="help-text">選填，建議停留點必拍。</div>
          </div>
        </div>

        <div class="form-group">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
            <label style="margin:0">現場監造工程師手寫簽名（滑鼠或手指簽署）</label>
            <button type="button" class="btn btn-sm btn-ghost" id="clearSigBtn">清除重簽</button>
          </div>
          <div class="sig-box"><canvas id="sigCanvas" width="660" height="130"></canvas></div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
          <button type="button" class="btn btn-outline" id="cancelInspBtn">取消</button>
          <button type="submit" class="btn btn-primary" id="saveInspBtn">存檔抽查紀錄（身分：${esc(API.state.role)}）</button>
        </div>
      </form>
    `);

    const listEl = document.getElementById('checkItemsList');
    const autoBox = document.getElementById('autoDefectBox');

    function renderItems() {
      const hasFail = itemsState.some((x) => x.result === 'X');
      autoBox.classList.toggle('hidden', !hasFail);
      listEl.innerHTML = itemsState.map((it, idx) => `
        <div class="check-row ${it.hold ? 'is-hold' : ''} ${it.result === 'X' ? 'is-fail' : ''}">
          <div class="check-row-top">
            <div style="flex:1;min-width:200px">
              <strong>#${it.no} ${it.hold ? '<span class="badge badge-hold">★ 停留點</span> ' : ''}${esc(it.title)}</strong>
              <div class="text-muted" style="font-size:12px;margin-top:2px">標準：${esc(it.std)}</div>
            </div>
            <div class="result-toggle">
              <button type="button" class="res-btn ${it.result === 'O' ? 'active-O' : ''}" data-idx="${idx}" data-val="O">○ 合格</button>
              <button type="button" class="res-btn ${it.result === 'X' ? 'active-X' : ''}" data-idx="${idx}" data-val="X">× 不合格</button>
              <button type="button" class="res-btn ${it.result === '/' ? 'active-NA' : ''}" data-idx="${idx}" data-val="/">／ 不適用</button>
            </div>
          </div>
          <input type="text" class="actual-inp mt-8" data-idx="${idx}" value="${esc(it.actual)}" placeholder="現場實測數值或不合格原因說明" style="width:100%;padding:6px 9px;border:1px solid var(--border);border-radius:6px;font-size:12.5px">
        </div>
      `).join('');

      listEl.querySelectorAll('.res-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const i = Number(b.dataset.idx);
          itemsState[i].result = b.dataset.val;
          if (b.dataset.val === 'X' && itemsState[i].actual === '現場實測符合標準') {
            itemsState[i].actual = '現場實測未達標準，已通知承商立即改善';
          }
          renderItems();
        });
      });
      listEl.querySelectorAll('.actual-inp').forEach((inp) => {
        inp.addEventListener('input', () => {
          itemsState[Number(inp.dataset.idx)].actual = inp.value;
        });
      });
    }
    renderItems();

    document.getElementById('allPassBtn').addEventListener('click', () => {
      itemsState.forEach((it) => { it.result = 'O'; });
      renderItems();
    });

    // Canvas 簽名板
    const canvas = document.getElementById('sigCanvas');
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    let drawing = false;
    let hasSigned = false;
    const getPos = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const pt = ev.touches ? ev.touches[0] : ev;
      return {
        x: (pt.clientX - rect.left) * (canvas.width / rect.width),
        y: (pt.clientY - rect.top) * (canvas.height / rect.height)
      };
    };
    const startDraw = (ev) => { drawing = true; hasSigned = true; const p = getPos(ev); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
    const moveDraw = (ev) => { if (!drawing) return; ev.preventDefault(); const p = getPos(ev); ctx.lineTo(p.x, p.y); ctx.stroke(); };
    const endDraw = () => { drawing = false; };
    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    window.addEventListener('mouseup', endDraw);
    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    canvas.addEventListener('touchend', endDraw);
    document.getElementById('clearSigBtn').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasSigned = false;
    });

    document.getElementById('inPhotoFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const hint = document.getElementById('inPhotoHint');
      hint.textContent = '壓縮上傳中…';
      try {
        const comp = await API.compressImageFile(f);
        uploadedPhotoUrl = await API.uploadCompressedPhoto(comp, 'inspect');
        hint.textContent = `已完成壓縮上傳（${comp.origKB}KB → ${comp.compressedKB}KB）`;
      } catch (err) {
        hint.textContent = '圖片處理失敗：' + err.message;
      }
    });

    document.getElementById('cancelInspBtn').addEventListener('click', closeModal);
    document.getElementById('inspForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const passCnt = itemsState.filter((x) => x.result === 'O').length;
      const failCnt = itemsState.filter((x) => x.result === 'X').length;
      const naCnt = itemsState.filter((x) => x.result === '/').length;
      const inspId = `INSP-${tpl.code}-${String(Date.now()).slice(-4)}`;
      const locVal = document.getElementById('inLoc').value.trim();
      const dateVal = document.getElementById('inDate').value;
      const wantAutoDef = failCnt > 0 && document.getElementById('autoCreateDefect').checked;
      const autoDefId = wantAutoDef ? `DEF-${String((appState.payload.defects || []).length + 1).padStart(3, '0')}` : '';

      const record = {
        id: inspId,
        form_code: tpl.code,
        form_name: tpl.name,
        inspect_date: dateVal,
        stage: document.getElementById('inStage').value,
        is_hold_point: itemsState.some((x) => x.hold),
        station_location: locVal,
        items: itemsState,
        pass_count: passCnt,
        fail_count: failCnt,
        na_count: naCnt,
        overall_result: failCnt > 0 ? '不合格' : '合格',
        note: document.getElementById('inNote').value.trim(),
        photo: uploadedPhotoUrl,
        signature: hasSigned ? canvas.toDataURL('image/png') : '',
        linked_defect_id: autoDefId,
        inspector: API.state.role,
        updated_at: API.nowTimestamp()
      };

      const failTitles = itemsState.filter((x) => x.result === 'X').map((x) => `${x.title}（${x.actual || x.std}）`).join('；');
      const autoDefect = wantAutoDef ? {
        id: autoDefId,
        source_type: '品質抽查',
        source_ref_id: inspId,
        location: locVal,
        station: (locVal.match(/\d+K\+\d+/i) || ['工區'])[0].toUpperCase(),
        issue_desc: `[${tpl.code} ${tpl.name}抽查不合格] ${failTitles}`,
        severity: document.getElementById('autoDefSev').value,
        notify_date: dateVal,
        due_date: document.getElementById('autoDefDue').value || dateVal,
        improve_measure: '',
        improve_date: '',
        verify_date: '',
        status: '待改善',
        photo_before: uploadedPhotoUrl,
        photo_during: '',
        photo_after: '',
        owner: (appState.payload.meta && appState.payload.meta.contractor_name) || '承攬廠商',
        verifier: '',
        updated_by: API.state.role,
        updated_at: API.nowTimestamp()
      } : null;

      const btn = document.getElementById('saveInspBtn');
      btn.disabled = true;
      const out = await API.mutate('save_inspection', { inspection: record, auto_defect: autoDefect });
      if (out.synced && out.res.payload) {
        appState.payload = out.res.payload;
        toast(wantAutoDef ? `已存檔抽查表 ${inspId} 並同步開立缺失單 ${autoDefId}！` : `已存檔施工抽查表 ${inspId}！`, 'ok');
      } else {
        appState.payload.inspections.push(record);
        if (autoDefect) appState.payload.defects.push(autoDefect);
        API.setCachedData(appState.payload);
        toast('目前離線：已暫存抽查紀錄於待同步佇列。', 'warn');
      }
      updateSyncStatusUi(!out.synced);
      closeModal();
      renderNav();
      renderCurrentModule();
    });
  }

  function openNewMatTestModal() {
    const benches = appState.payload.material_benchmarks || [];
    let photoUrl = '';
    openModal('登錄材料進場／抽試驗紀錄', `
      <form id="matForm">
        <div class="form-group">
          <label>選擇契約材料項目</label>
          <select id="mtBench">
            ${benches.map((b) => `<option value="${esc(b.id)}">[${esc(b.contract_item)}] ${esc(b.name)}（${esc(b.unit)}）</option>`).join('')}
          </select>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>進場日期</label><input type="date" id="mtDeliv" value="${todayStr()}" required></div>
          <div class="form-group"><label>進場批量</label><input type="number" step="0.1" id="mtQty" value="60" required></div>
          <div class="form-group"><label>抽驗日期</label><input type="date" id="mtSampleDate" value="${todayStr()}" required></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>抽驗數量</label><input type="number" step="1" id="mtSampleQty" value="1" required></div>
          <div class="form-group"><label>組數單位</label><input type="text" id="mtSampleUnit" value="組（抗壓）"></div>
          <div class="form-group"><label>試驗判定</label><select id="mtResult"><option>合格</option><option>待報告</option><option>不合格</option></select></div>
        </div>
        <div class="form-row-2">
          <div class="form-group"><label>報告歸檔編號</label><input type="text" id="mtArchive" placeholder="例：TC-210-008" required></div>
          <div class="form-group"><label>會驗人員</label><input type="text" id="mtWit" placeholder="填寫監造與品管會驗人員"></div>
        </div>
        <div class="form-group"><label>備註（坍度／氯離子／抗壓強度等實測值）</label><input type="text" id="mtNote" placeholder="例：坍度 14.5cm、氯離子 0.04kg/m³"></div>
        <div class="form-group"><label>會驗現場照片（自動壓縮）</label><input type="file" id="mtPhoto" accept="image/*"><div id="mtPhotoHint" class="help-text">選填</div></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
          <button type="button" class="btn btn-outline" id="cancelMatBtn">取消</button>
          <button type="submit" class="btn btn-primary">存檔並同步</button>
        </div>
      </form>
    `);
    document.getElementById('cancelMatBtn').addEventListener('click', closeModal);
    document.getElementById('mtPhoto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const h = document.getElementById('mtPhotoHint');
      h.textContent = '壓縮上傳中…';
      const comp = await API.compressImageFile(f);
      photoUrl = await API.uploadCompressedPhoto(comp, 'material');
      h.textContent = `已上傳（${comp.origKB}KB → ${comp.compressedKB}KB）`;
    });
    document.getElementById('matForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = benches.find((x) => x.id === document.getElementById('mtBench').value) || benches[0];
      const rec = {
        id: 'MT-' + String((appState.payload.material_tests || []).length + 1).padStart(3, '0'),
        mat_id: b.id,
        contract_item: b.contract_item,
        material_name: b.name,
        delivery_date: document.getElementById('mtDeliv').value,
        batch_qty: Number(document.getElementById('mtQty').value) || 0,
        unit: b.unit,
        sample_date: document.getElementById('mtSampleDate').value,
        sample_qty: Number(document.getElementById('mtSampleQty').value) || 1,
        sample_unit: document.getElementById('mtSampleUnit').value.trim(),
        result: document.getElementById('mtResult').value,
        archive_no: document.getElementById('mtArchive').value.trim(),
        witnesses: document.getElementById('mtWit').value.trim(),
        note: document.getElementById('mtNote').value.trim(),
        photo: photoUrl,
        updated_by: API.state.role,
        updated_at: API.nowTimestamp()
      };
      const out = await API.mutate('save_material_test', rec);
      if (out.synced && out.res.payload) appState.payload = out.res.payload;
      else appState.payload.material_tests.push(rec);
      updateSyncStatusUi(!out.synced);
      closeModal();
      toast(`已登錄材料檢試驗 ${rec.id}！`, 'ok');
      renderCurrentModule();
    });
  }

  /* ==================== M4 缺失追蹤閉環 ==================== */
  function renderM4Defects(container) {
    const all = appState.payload.defects || [];
    const statuses = ['ALL', '待改善', '待複驗', '已結案'];
    const sources = ['ALL', ...new Set(all.map((d) => d.source_type).filter(Boolean))];
    const filtered = [...all].reverse().filter((d) => {
      if (appState.defectFilterStatus !== 'ALL' && d.status !== appState.defectFilterStatus) return false;
      if (appState.defectFilterSource !== 'ALL' && d.source_type !== appState.defectFilterSource) return false;
      return true;
    });

    const today = todayStr();

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">⚠️ 缺失追蹤閉環看板（總計 ${all.length} 件｜待結案 ${getOpenDefectCount()} 件）</h3>
          <button type="button" class="btn btn-danger" id="newDefectBtn">＋ 開立新缺失單</button>
        </div>
        <div class="filter-bar" style="margin-bottom:0">
          ${statuses.map((st) => `
            <button type="button" class="chip ${appState.defectFilterStatus === st ? 'active' : ''}" data-st="${st}">
              ${st === 'ALL' ? `全部 (${all.length})` : `${st} (${all.filter((d) => d.status === st).length})`}
            </button>
          `).join('')}
          <select id="defSourceSel" style="margin-left:auto">
            ${sources.map((s) => `<option value="${esc(s)}" ${appState.defectFilterSource === s ? 'selected' : ''}>${s === 'ALL' ? '全部缺失來源' : esc(s)}</option>`).join('')}
          </select>
        </div>
      </div>

      ${filtered.map((d) => {
        const isClosed = d.status === '已結案';
        const isOverdue = !isClosed && d.due_date && d.due_date < today;
        const statusCls = isClosed ? 'badge-ok' : (d.status === '待複驗' ? 'badge-info' : 'badge-danger');
        return `
          <article class="card" style="border-left:5px solid ${isClosed ? 'var(--ok)' : (d.status === '待複驗' ? 'var(--info)' : 'var(--danger)')}">
            <div class="card-header">
              <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                <span class="mono fw-bold" style="font-size:15px">${esc(d.id)}</span>
                <span class="badge ${statusCls}">${esc(d.status)}</span>
                <span class="badge badge-neutral">${esc(d.source_type)}</span>
                <span class="badge badge-info mono">${esc(d.station || '')}</span>
                ${isOverdue ? '<span class="badge badge-danger">⏰ 已逾限改日</span>' : ''}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${!isClosed ? `<button type="button" class="btn btn-sm btn-outline edit-def-btn" data-id="${esc(d.id)}">📝 登錄改善／補照</button>` : ''}
                ${!isClosed ? `<button type="button" class="btn btn-sm btn-ok close-def-btn" data-id="${esc(d.id)}">✅ 監造複驗結案</button>` : `<span class="text-ok fw-bold" style="font-size:12.5px">已於 ${esc(d.verify_date)} 複驗結案（${esc(d.verifier)}）</span>`}
              </div>
            </div>

            <div style="font-weight:700;margin-bottom:4px">📍 ${esc(d.location)}</div>
            <div style="margin-bottom:6px"><strong>缺失說明：</strong>${esc(d.issue_desc)}</div>
            <div style="background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;padding:8px 10px;font-size:13px">
              <strong>改善對策與情形：</strong>${esc(d.improve_measure || '尚未填報改善對策')}
            </div>

            <div class="defect-photo-grid">
              ${[
                ['改善前（缺失現況）', d.photo_before],
                ['改善中（施工處置）', d.photo_during],
                ['改善後（複驗現況）', d.photo_after]
              ].map(([lbl, url]) => `
                <div class="defect-photo-slot">
                  <div class="slot-label">${lbl}</div>
                  ${url ? `<img ${imgSrcAttr(url)} class="def-img" data-url="${esc(url)}" data-cap="${esc(d.id + ' ' + lbl)}" alt="${lbl}">` : `<div class="slot-empty">尚未上傳照片</div>`}
                </div>
              `).join('')}
            </div>

            <div class="mt-12 text-muted" style="font-size:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
              <span>通知日：${esc(d.notify_date)} ｜ 限改日：${esc(d.due_date)} ｜ 責任：${esc(d.owner)}</span>
              <span>來源單號：${esc(d.source_ref_id || '現場開立')}</span>
            </div>
          </article>
        `;
      }).join('') || '<div class="card text-center text-muted">目前無符合條件之缺失追蹤項目。</div>'}
    `;

    container.querySelectorAll('.chip').forEach((c) => {
      c.addEventListener('click', () => {
        appState.defectFilterStatus = c.dataset.st;
        renderM4Defects(container);
      });
    });
    document.getElementById('defSourceSel').addEventListener('change', (e) => {
      appState.defectFilterSource = e.target.value;
      renderM4Defects(container);
    });
    document.getElementById('newDefectBtn').addEventListener('click', openNewDefectModal);

    container.querySelectorAll('.def-img').forEach((img) => {
      img.addEventListener('click', () => openLightbox(img.dataset.url, img.dataset.cap));
    });
    container.querySelectorAll('.edit-def-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = all.find((x) => x.id === btn.dataset.id);
        if (d) openDefectUpdateModal(d, false);
      });
    });
    container.querySelectorAll('.close-def-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = all.find((x) => x.id === btn.dataset.id);
        if (d) openDefectUpdateModal(d, true);
      });
    });
  }

  function openNewDefectModal() {
    let photoBefore = '';
    openModal('開立現場缺失追蹤單', `
      <form id="newDefForm">
        <div class="form-row-3">
          <div class="form-group"><label>缺失來源</label><select id="dfSrc"><option>品質抽查</option><option>職安衛</option><option>生態檢核</option><option>機關督導</option></select></div>
          <div class="form-group"><label>樁號</label><input type="text" id="dfSta" placeholder="例：2K+260" required></div>
          <div class="form-group"><label>嚴重度</label><select id="dfSev"><option>一般</option><option>重大</option></select></div>
        </div>
        <div class="form-group"><label>缺失位置</label><input type="text" id="dfLoc" placeholder="例：右岸新建護岸伸縮縫止水帶處" required></div>
        <div class="form-group"><label>缺失內容說明</label><textarea id="dfDesc" rows="3" required></textarea></div>
        <div class="form-row-2">
          <div class="form-group"><label>通知日期</label><input type="date" id="dfNotify" value="${todayStr()}" required></div>
          <div class="form-group"><label>限期改善日期</label><input type="date" id="dfDue" value="${todayStr()}" required></div>
        </div>
        <div class="form-group"><label>改善前現場照片（自動壓縮）</label><input type="file" id="dfPhoto" accept="image/*"><div id="dfPhotoHint" class="help-text">選填</div></div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-outline" id="cancelDfBtn">取消</button>
          <button type="submit" class="btn btn-danger">開立缺失並通知同步</button>
        </div>
      </form>
    `);
    document.getElementById('cancelDfBtn').addEventListener('click', closeModal);
    document.getElementById('dfPhoto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const comp = await API.compressImageFile(f);
      photoBefore = await API.uploadCompressedPhoto(comp, 'defect_before');
      document.getElementById('dfPhotoHint').textContent = `已壓縮上傳（${comp.origKB}KB → ${comp.compressedKB}KB）`;
    });
    document.getElementById('newDefForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const rec = {
        id: 'DEF-' + String((appState.payload.defects || []).length + 1).padStart(3, '0'),
        source_type: document.getElementById('dfSrc').value,
        source_ref_id: 'FIELD-MANUAL',
        location: document.getElementById('dfLoc').value.trim(),
        station: document.getElementById('dfSta').value.trim(),
        issue_desc: document.getElementById('dfDesc').value.trim(),
        severity: document.getElementById('dfSev').value,
        notify_date: document.getElementById('dfNotify').value,
        due_date: document.getElementById('dfDue').value,
        improve_measure: '',
        improve_date: '',
        verify_date: '',
        status: '待改善',
        photo_before: photoBefore,
        photo_during: '',
        photo_after: '',
        owner: (appState.payload.meta && appState.payload.meta.contractor_name) || '承攬廠商',
        verifier: '',
        updated_by: API.state.role,
        updated_at: API.nowTimestamp()
      };
      const out = await API.mutate('save_defect', rec);
      if (out.synced && out.res.payload) appState.payload = out.res.payload;
      else appState.payload.defects.push(rec);
      updateSyncStatusUi(!out.synced);
      closeModal();
      renderNav();
      toast(`已開立缺失單 ${rec.id}！`, 'ok');
      renderCurrentModule();
    });
  }

  function openDefectUpdateModal(defect, defaultClose) {
    let pDuring = defect.photo_during || '';
    let pAfter = defect.photo_after || '';
    openModal(`${defaultClose ? '監造複驗結案' : '登錄改善進度'}：${defect.id}`, `
      <form id="updDefForm">
        <div class="mb-12" style="background:var(--surface-alt);padding:10px;border-radius:8px;font-size:13px">
          <strong>${esc(defect.station)} ${esc(defect.location)}</strong><br>${esc(defect.issue_desc)}
        </div>
        <div class="form-group">
          <label>承商改善對策與實際辦理情形</label>
          <textarea id="udMeasure" rows="3" required>${esc(defect.improve_measure || '')}</textarea>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label>更新狀態</label>
            <select id="udStatus">
              <option value="待改善" ${!defaultClose && defect.status === '待改善' ? 'selected' : ''}>待改善</option>
              <option value="待複驗" ${!defaultClose && defect.status !== '已結案' ? 'selected' : ''}>待複驗（承商已改善）</option>
              <option value="已結案" ${defaultClose ? 'selected' : ''}>已結案（監造複驗合格）</option>
            </select>
          </div>
          <div class="form-group"><label>改善／複驗日期</label><input type="date" id="udDate" value="${todayStr()}" required></div>
        </div>
        <div class="form-row-2">
          <div class="form-group"><label>上傳「改善中」照片（選填）</label><input type="file" id="udPhotoMid" accept="image/*"><div id="udMidHint" class="help-text">${pDuring ? '已有照片' : '未上傳'}</div></div>
          <div class="form-group"><label>上傳「改善後」照片（建議）</label><input type="file" id="udPhotoAfter" accept="image/*"><div id="udAfterHint" class="help-text">${pAfter ? '已有照片' : '未上傳'}</div></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
          <button type="button" class="btn btn-outline" id="cancelUdBtn">取消</button>
          <button type="submit" class="btn ${defaultClose ? 'btn-ok' : 'btn-primary'}">儲存更新（身分：${esc(API.state.role)}）</button>
        </div>
      </form>
    `);
    document.getElementById('cancelUdBtn').addEventListener('click', closeModal);
    document.getElementById('udPhotoMid').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const comp = await API.compressImageFile(f);
      pDuring = await API.uploadCompressedPhoto(comp, 'defect_during');
      document.getElementById('udMidHint').textContent = `已上傳（${comp.compressedKB}KB）`;
    });
    document.getElementById('udPhotoAfter').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const comp = await API.compressImageFile(f);
      pAfter = await API.uploadCompressedPhoto(comp, 'defect_after');
      document.getElementById('udAfterHint').textContent = `已上傳（${comp.compressedKB}KB）`;
    });
    document.getElementById('updDefForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const newStatus = document.getElementById('udStatus').value;
      const dVal = document.getElementById('udDate').value;
      const updated = {
        ...defect,
        improve_measure: document.getElementById('udMeasure').value.trim(),
        status: newStatus,
        improve_date: defect.improve_date || dVal,
        verify_date: newStatus === '已結案' ? dVal : defect.verify_date,
        verifier: newStatus === '已結案' ? API.state.role : defect.verifier,
        photo_during: pDuring,
        photo_after: pAfter,
        updated_by: API.state.role,
        updated_at: API.nowTimestamp()
      };
      const out = await API.mutate('update_defect', updated);
      if (out.synced && out.res.payload) appState.payload = out.res.payload;
      else {
        const idx = appState.payload.defects.findIndex((x) => x.id === defect.id);
        if (idx >= 0) appState.payload.defects[idx] = updated;
      }
      updateSyncStatusUi(!out.synced);
      closeModal();
      renderNav();
      toast(newStatus === '已結案' ? `缺失 ${defect.id} 已完成監造複驗結案！` : `已更新缺失 ${defect.id} 狀態為「${newStatus}」。`, 'ok');
      renderCurrentModule();
    });
  }

  /* ==================== M5 1:1000 三層套疊圖台＆標準圖快查庫 ==================== */
  function renderM5Map(container) {
    const m = appState.payload.meta || {};
    const layers = m.overlay_layers || [];
    const sheets = m.ref_drawings || [];
    const pins = appState.payload.map_pins || [];
    const ms = appState.mapState;

    const pinClassMap = { '巡查正常': 'pin-normal', '品質查核': 'pin-qc', '缺失追蹤': 'pin-defect', '設計警戒': 'pin-alert' };
    const visiblePins = pins.filter((p) => ms.pinFilter === 'ALL' || p.category === ms.pinFilter);

    container.innerHTML = `
      <div class="subtabs">
        <button type="button" class="subtab-btn ${appState.mapSubTab === 'overlay' ? 'active' : ''}" data-sub="overlay">
          🗺️ 1:1000 三層圖紙精準套疊（${pins.length} 個現場點位）
        </button>
        <button type="button" class="subtab-btn ${appState.mapSubTab === 'sheets' ? 'active' : ''}" data-sub="sheets">
          📐 設計標準圖快查庫（${sheets.length} 張高解析原圖）
        </button>
      </div>

      ${appState.mapSubTab === 'overlay' ? `
        <div class="map-layout">
          <aside class="map-controls-panel">
            <h3 class="card-title mb-12">圖層套疊與透明度控制</h3>
            ${layers.map((l) => {
              const st = ms.layers[l.id] || { on: l.default_on, opacity: l.default_opacity, dx: 0, dy: 0 };
              return `
                <div class="layer-control-card">
                  <label class="layer-header">
                    <input type="checkbox" class="layer-toggle" data-lid="${esc(l.id)}" ${st.on ? 'checked' : ''}>
                    <span class="layer-swatch" style="background:${esc(l.color || '#1e293b')}"></span>
                    <span>${esc(l.name)}</span>
                  </label>
                  <div class="slider-row">
                    <span>透明</span>
                    <input type="range" class="layer-opacity" data-lid="${esc(l.id)}" min="0" max="100" value="${st.opacity}">
                    <span class="mono" id="opVal_${esc(l.id)}">${st.opacity}%</span>
                  </div>
                  ${!l.is_base ? `
                    <div class="slider-row" style="margin-top:4px">
                      <span>微調</span>
                      <button type="button" class="btn btn-sm btn-outline nudge-btn" data-lid="${esc(l.id)}" data-axis="dx" data-delta="-2">←</button>
                      <button type="button" class="btn btn-sm btn-outline nudge-btn" data-lid="${esc(l.id)}" data-axis="dx" data-delta="2">→</button>
                      <button type="button" class="btn btn-sm btn-outline nudge-btn" data-lid="${esc(l.id)}" data-axis="dy" data-delta="-2">↑</button>
                      <button type="button" class="btn btn-sm btn-outline nudge-btn" data-lid="${esc(l.id)}" data-axis="dy" data-delta="2">↓</button>
                      <span class="mono" style="font-size:11px">(${st.dx},${st.dy})</span>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}

            <div class="mt-12">
              <div class="fw-bold mb-8" style="font-size:12.5px">現場標記點篩選</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${['ALL', '巡查正常', '品質查核', '缺失追蹤', '設計警戒'].map((cat) => `
                  <button type="button" class="chip pin-cat-chip ${ms.pinFilter === cat ? 'active' : ''}" data-cat="${cat}">
                    ${cat === 'ALL' ? '全部' : cat}
                  </button>
                `).join('')}
              </div>
            </div>

            <div class="mt-12" style="display:flex;flex-direction:column;gap:7px">
              <button type="button" class="btn ${ms.pinMode ? 'btn-danger' : 'btn-accent'} btn-block" id="togglePinModeBtn">
                ${ms.pinMode ? '🔴 請直接點選右側圖面定位（按此取消）' : '📍 在圖面點選新增現場標記'}
              </button>
              <button type="button" class="btn btn-outline btn-block" id="exportMapPngBtn">📸 匯出目前套疊圖截圖（PNG）</button>
            </div>
          </aside>

          <div class="map-viewport-card">
            <div class="map-toolbar">
              <div style="font-size:12.5px;color:var(--text-muted)">
                ${ms.pinMode ? '<strong class="text-danger">標記定位模式：請點擊圖面任一位置新增工區圖釘</strong>' : '滑鼠拖曳／手指平移・滾輪或右側按鈕縮放・點選彩色圖釘檢視現場照片'}
              </div>
              <div style="display:flex;gap:6px;align-items:center">
                <button type="button" class="btn btn-sm btn-outline" id="mapZoomOut">－</button>
                <span class="mono fw-bold" id="mapZoomLabel" style="min-width:44px;text-align:center">${Math.round(ms.scale * 100)}%</span>
                <button type="button" class="btn btn-sm btn-outline" id="mapZoomIn">＋</button>
                <button type="button" class="btn btn-sm btn-outline" id="mapResetBtn">重置視角</button>
              </div>
            </div>

            <div class="map-stage ${ms.pinMode ? 'pin-mode' : ''}" id="mapStage">
              <div class="map-canvas-wrap" id="mapCanvasWrap" style="transform:translate(${ms.tx}px, ${ms.ty}px) scale(${ms.scale})">
                ${layers.map((l) => {
                  const st = ms.layers[l.id] || { on: l.default_on, opacity: l.default_opacity, dx: 0, dy: 0 };
                  return `<img class="map-layer-img" id="layerImg_${esc(l.id)}" ${imgSrcAttr(l.url)} alt="${esc(l.name)}" style="display:${st.on ? 'block' : 'none'};opacity:${st.opacity / 100};left:${st.dx}px;top:${st.dy}px">`;
                }).join('')}

                ${visiblePins.map((pin, idx) => `
                  <button type="button" class="map-pin ${pinClassMap[pin.category] || 'pin-normal'}" data-pid="${esc(pin.id)}" style="left:${pin.x_pct}%;top:${pin.y_pct}%" title="${esc(pin.station + ' ' + pin.title)}">
                    <span>${idx + 1}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      ` : `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📐 設計標準圖快查庫（點擊任一張開啟高解析縮放燈箱）</h3>
          </div>
          <div class="sheet-gallery">
            ${sheets.map((s) => `
              <div class="sheet-card" data-url="${esc(s.url)}" data-cap="${esc(s.code + '｜' + s.title)}">
                <img ${imgSrcAttr(s.url)} alt="${esc(s.title)}" loading="lazy">
                <div class="sheet-card-body">
                  <span class="badge badge-info mono">${esc(s.code)}</span>
                  <div class="fw-bold mt-8" style="font-size:13.5px">${esc(s.title)}</div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `}
    `;

    container.querySelectorAll('.subtab-btn').forEach((b) => {
      b.addEventListener('click', () => {
        appState.mapSubTab = b.dataset.sub;
        renderM5Map(container);
      });
    });

    if (appState.mapSubTab === 'sheets') {
      container.querySelectorAll('.sheet-card').forEach((c) => {
        c.addEventListener('click', () => openLightbox(c.dataset.url, c.dataset.cap));
      });
      return;
    }

    // 圖層開關、透明度、微調
    container.querySelectorAll('.layer-toggle').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.lid;
        ms.layers[id].on = cb.checked;
        const img = document.getElementById('layerImg_' + id);
        if (img) img.style.display = cb.checked ? 'block' : 'none';
      });
    });
    container.querySelectorAll('.layer-opacity').forEach((rng) => {
      rng.addEventListener('input', () => {
        const id = rng.dataset.lid;
        ms.layers[id].opacity = Number(rng.value);
        const img = document.getElementById('layerImg_' + id);
        const lbl = document.getElementById('opVal_' + id);
        if (img) img.style.opacity = String(Number(rng.value) / 100);
        if (lbl) lbl.textContent = rng.value + '%';
      });
    });
    container.querySelectorAll('.nudge-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.lid;
        ms.layers[id][btn.dataset.axis] += Number(btn.dataset.delta);
        renderM5Map(container);
      });
    });
    container.querySelectorAll('.pin-cat-chip').forEach((c) => {
      c.addEventListener('click', () => {
        ms.pinFilter = c.dataset.cat;
        renderM5Map(container);
      });
    });

    document.getElementById('togglePinModeBtn').addEventListener('click', () => {
      ms.pinMode = !ms.pinMode;
      renderM5Map(container);
    });

    // 縮放與拖曳
    const stage = document.getElementById('mapStage');
    const wrap = document.getElementById('mapCanvasWrap');
    const zLabel = document.getElementById('mapZoomLabel');
    const applyTransform = () => {
      wrap.style.transform = `translate(${ms.tx}px, ${ms.ty}px) scale(${ms.scale})`;
      zLabel.textContent = Math.round(ms.scale * 100) + '%';
    };

    // 初次依視窗寬度自動適配
    if (stage.clientWidth > 0 && ms.scale === 0.72) {
      ms.scale = Math.max(0.32, Math.min(0.95, +((stage.clientWidth - 20) / 1158).toFixed(2)));
      ms.tx = 10;
      ms.ty = 10;
      applyTransform();
    }

    document.getElementById('mapZoomIn').addEventListener('click', () => { ms.scale = Math.min(2.6, +(ms.scale * 1.2).toFixed(2)); applyTransform(); });
    document.getElementById('mapZoomOut').addEventListener('click', () => { ms.scale = Math.max(0.28, +(ms.scale / 1.2).toFixed(2)); applyTransform(); });
    document.getElementById('mapResetBtn').addEventListener('click', () => {
      ms.scale = Math.max(0.32, Math.min(0.95, +((stage.clientWidth - 20) / 1158).toFixed(2)));
      ms.tx = 10;
      ms.ty = 10;
      applyTransform();
    });

    stage.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.12 : 0.89;
      ms.scale = Math.max(0.28, Math.min(2.8, +(ms.scale * factor).toFixed(2)));
      applyTransform();
    }, { passive: false });

    let dragging = false;
    let movedDist = 0;
    let startX = 0;
    let startY = 0;
    let origTx = 0;
    let origTy = 0;

    stage.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('.map-pin')) return;
      dragging = true;
      movedDist = 0;
      startX = ev.clientX;
      startY = ev.clientY;
      origTx = ms.tx;
      origTy = ms.ty;
      stage.classList.add('dragging');
      stage.setPointerCapture(ev.pointerId);
    });
    stage.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      movedDist = Math.hypot(dx, dy);
      if (!ms.pinMode || movedDist > 6) {
        ms.tx = origTx + dx;
        ms.ty = origTy + dy;
        applyTransform();
      }
    });
    stage.addEventListener('pointerup', (ev) => {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove('dragging');
      if (ms.pinMode && movedDist < 6) {
        const rect = wrap.getBoundingClientRect();
        const xPct = +(((ev.clientX - rect.left) / rect.width) * 100).toFixed(1);
        const yPct = +(((ev.clientY - rect.top) / rect.height) * 100).toFixed(1);
        if (xPct >= 0 && xPct <= 100 && yPct >= 0 && yPct <= 100) {
          openNewMapPinModal(xPct, yPct);
        }
      }
    });

    // 點擊圖釘看明細
    container.querySelectorAll('.map-pin').forEach((pBtn) => {
      pBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const pin = pins.find((x) => x.id === pBtn.dataset.pid);
        if (!pin) return;
        openModal(`工區定位點：${pin.station}｜${pin.title}`, `
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <span class="badge badge-info">${esc(pin.category)}</span>
            <span class="badge badge-neutral">${esc(pin.bank_side)}</span>
            <span class="badge ${pin.status === '正常' || pin.status === '已結案' ? 'badge-ok' : 'badge-warn'}">${esc(pin.status)}</span>
            ${pin.linked_record_id ? `<span class="badge badge-neutral mono">關聯：${esc(pin.linked_record_id)}</span>` : ''}
          </div>
          <p style="margin:0 0 12px">${esc(pin.description)}</p>
          ${pin.photo ? `<img ${imgSrcAttr(pin.photo)} style="width:100%;max-height:360px;object-fit:contain;border-radius:8px;border:1px solid var(--border);cursor:pointer" id="pinDetailImg">` : ''}
          <div class="mt-12 text-muted" style="font-size:12px">座標：(${pin.x_pct}%, ${pin.y_pct}%) ｜ 標註者：${esc(pin.created_by || '')} ｜ 更新：${esc(pin.updated_at || '')}</div>
        `);
        const img = document.getElementById('pinDetailImg');
        if (img) img.addEventListener('click', () => openLightbox(pin.photo, `${pin.station}｜${pin.title}`));
      });
    });

    // 匯出套疊圖 PNG
    document.getElementById('exportMapPngBtn').addEventListener('click', () => exportOverlayCanvasPng(layers, visiblePins));
  }

  function openNewMapPinModal(xPct, yPct) {
    let photoUrl = '';
    openModal(`新增工區圖面標記（圖面位置 ${xPct}%, ${yPct}%）`, `
      <form id="pinForm">
        <div class="form-row-3">
          <div class="form-group"><label>樁號</label><input type="text" id="pnSta" placeholder="例：2K+250" required></div>
          <div class="form-group"><label>岸別／位置</label><input type="text" id="pnBank" placeholder="例：右岸新建護岸" required></div>
          <div class="form-group"><label>標記分類</label><select id="pnCat"><option>巡查正常</option><option>品質查核</option><option>缺失追蹤</option><option>設計警戒</option></select></div>
        </div>
        <div class="form-group"><label>標記標題</label><input type="text" id="pnTitle" placeholder="簡述此點現況或查核項目" required></div>
        <div class="form-group"><label>現況說明</label><textarea id="pnDesc" rows="2" required></textarea></div>
        <div class="form-group"><label>附掛現場照片（自動壓縮）</label><input type="file" id="pnPhoto" accept="image/*"><div id="pnPhotoHint" class="help-text">選填</div></div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-outline" id="cancelPinBtn">取消</button>
          <button type="submit" class="btn btn-primary">上圖並同步團隊</button>
        </div>
      </form>
    `);
    document.getElementById('cancelPinBtn').addEventListener('click', closeModal);
    document.getElementById('pnPhoto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const comp = await API.compressImageFile(f);
      photoUrl = await API.uploadCompressedPhoto(comp, 'mappin');
      document.getElementById('pnPhotoHint').textContent = `已上傳（${comp.compressedKB}KB）`;
    });
    document.getElementById('pinForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const rec = {
        id: 'PIN-' + String((appState.payload.map_pins || []).length + 1).padStart(2, '0'),
        x_pct: xPct,
        y_pct: yPct,
        station: document.getElementById('pnSta').value.trim(),
        bank_side: document.getElementById('pnBank').value.trim(),
        category: document.getElementById('pnCat').value,
        title: document.getElementById('pnTitle').value.trim(),
        description: document.getElementById('pnDesc').value.trim(),
        status: document.getElementById('pnCat').value === '缺失追蹤' ? '待改善' : '正常',
        linked_record_id: '',
        photo: photoUrl,
        created_by: API.state.role,
        updated_at: API.nowTimestamp()
      };
      const out = await API.mutate('save_map_pin', rec);
      if (out.synced && out.res.payload) appState.payload = out.res.payload;
      else appState.payload.map_pins.push(rec);
      appState.mapState.pinMode = false;
      updateSyncStatusUi(!out.synced);
      closeModal();
      toast(`已新增工區標記 ${rec.id}！`, 'ok');
      renderCurrentModule();
    });
  }

  async function exportOverlayCanvasPng(layers, pins) {
    const ms = appState.mapState;
    const W = 1600;
    const H = 1132;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const loadImg = (url) => new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = url;
    });

    try {
      for (const l of layers) {
        const st = ms.layers[l.id];
        if (!st || !st.on) continue;
        const resolvedUrl = await API.resolveAssetUrl(l.url);
        const im = await loadImg(resolvedUrl);
        ctx.save();
        ctx.globalAlpha = st.opacity / 100;
        const scaleRatio = W / 1158;
        ctx.drawImage(im, st.dx * scaleRatio, st.dy * scaleRatio, W, H);
        ctx.restore();
      }

      const colorMap = { '巡查正常': '#16a34a', '品質查核': '#2563eb', '缺失追蹤': '#dc2626', '設計警戒': '#d97706' };
      pins.forEach((p, i) => {
        const cx = (p.x_pct / 100) * W;
        const cy = (p.y_pct / 100) * H;
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.fillStyle = colorMap[p.category] || '#0f5132';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), cx, cy);
      });

      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `工區套疊圖截圖_${todayStr()}.png`;
      a.click();
      toast('已匯出高解析套疊圖 PNG！', 'ok');
    } catch (err) {
      toast('截圖合成失敗：' + err.message, 'danger');
    }
  }

  /* ==================== M6 水利現場四合一離線計算工具 ==================== */
  function renderM6Calc(container) {
    const ci = appState.calcInputs;
    const stations = appState.payload.profile_stations || [];

    container.innerHTML = `
      <div class="subtabs">
        <button type="button" class="subtab-btn ${appState.calcSubTab === 'rebar' ? 'active' : ''}" data-csub="rebar">1. 鋼筋搭接／保護層</button>
        <button type="button" class="subtab-btn ${appState.calcSubTab === 'concrete' ? 'active' : ''}" data-csub="concrete">2. 混凝土試體／車次</button>
        <button type="button" class="subtab-btn ${appState.calcSubTab === 'anchor' ? 'active' : ''}" data-csub="anchor">3. 化學錨栓／止水洩水</button>
        <button type="button" class="subtab-btn ${appState.calcSubTab === 'elevation' ? 'active' : ''}" data-csub="elevation">4. 護岸樁號高程快查</button>
      </div>
      <div id="calcPanelMount"></div>
    `;

    container.querySelectorAll('[data-csub]').forEach((b) => {
      b.addEventListener('click', () => {
        appState.calcSubTab = b.dataset.csub;
        renderM6Calc(container);
      });
    });

    const mount = document.getElementById('calcPanelMount');
    if (appState.calcSubTab === 'rebar') {
      const r = Calc.calcRebar(ci.rebar);
      mount.innerHTML = `
        <section class="card">
          <div class="card-header"><h3 class="card-title">🔩 鋼筋伸展／搭接／彎鉤與水利保護層速算（100% 離線可用）</h3></div>
          <div class="form-row-3">
            <div class="form-group">
              <label>鋼筋號數</label>
              <select id="crSize">
                ${Object.keys(Calc.REBAR_SPECS).map((k) => `<option value="${k}" ${ci.rebar.size === k ? 'selected' : ''}>${k}（直徑 ${Calc.REBAR_SPECS[k].db_mm} mm）</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>鋼筋降伏強度 fy</label>
              <select id="crFy">
                <option value="2800" ${ci.rebar.fy == 2800 ? 'selected' : ''}>SD280W（2800 kgf/cm²）</option>
                <option value="4200" ${ci.rebar.fy == 4200 ? 'selected' : ''}>SD420W（4200 kgf/cm²）</option>
              </select>
            </div>
            <div class="form-group">
              <label>混凝土強度 fc'</label>
              <select id="crFc">
                <option value="140" ${ci.rebar.fc == 140 ? 'selected' : ''}>140 kgf/cm²</option>
                <option value="210" ${ci.rebar.fc == 210 ? 'selected' : ''}>210 kgf/cm²（護岸主結構）</option>
                <option value="280" ${ci.rebar.fc == 280 ? 'selected' : ''}>280 kgf/cm²</option>
              </select>
            </div>
          </div>
          <div class="form-row-3">
            <div class="form-group">
              <label>搭接等級</label>
              <select id="crSplice">
                <option value="B" ${ci.rebar.spliceClass === 'B' ? 'selected' : ''}>乙級搭接（1.3 ld，現場常態）</option>
                <option value="A" ${ci.rebar.spliceClass === 'A' ? 'selected' : ''}>甲級搭接（1.0 ld）</option>
              </select>
            </div>
            <div class="form-group">
              <label>接觸環境（決定保護層）</label>
              <select id="crExp">
                <option value="water_soil" ${ci.rebar.exposure === 'water_soil' ? 'selected' : ''}>經常與水及土壤接觸（7.5cm + 6mm）</option>
                <option value="general" ${ci.rebar.exposure === 'general' ? 'selected' : ''}>一般空氣暴露面（5.0cm + 6mm）</option>
              </select>
            </div>
            <div class="form-group">
              <label>頂層鋼筋（下方灌漿 &gt; 30cm）</label>
              <select id="crTop">
                <option value="0" ${!ci.rebar.isTopBar ? 'selected' : ''}>否（ψt = 1.0）</option>
                <option value="1" ${ci.rebar.isTopBar ? 'selected' : ''}>是（ψt = 1.3）</option>
              </select>
            </div>
          </div>

          <div class="calc-result-grid">
            <div class="calc-metric warn-box"><div class="cm-label">保護層基準＋容許</div><div class="cm-val">${r.coverBase} + 0.6 = ${r.coverTotal} cm</div></div>
            <div class="calc-metric"><div class="cm-label">受拉搭接長度</div><div class="cm-val">${r.lap_cm} cm</div></div>
            <div class="calc-metric"><div class="cm-label">基本伸展長度 ld</div><div class="cm-val">${r.ld_cm} cm</div></div>
            <div class="calc-metric"><div class="cm-label">90° 彎鉤伸展 ldh / 尾段</div><div class="cm-val">${r.ldh_cm} / ${r.hook90_tail_cm} cm</div></div>
            <div class="calc-metric"><div class="cm-label">單位重／斷面積</div><div class="cm-val">${r.wt_kg_m} kg/m</div></div>
          </div>
          <div class="mt-12" style="background:#fff7ed;border:1px solid #fdba74;border-radius:8px;padding:10px 12px;font-size:13px">
            <strong>📌 現場監造提醒：</strong>${esc(r.coverNote)}<br>${esc(r.gradeWarning)}
          </div>
        </section>
      `;

      const bindRebar = () => {
        ci.rebar.size = document.getElementById('crSize').value;
        ci.rebar.fy = Number(document.getElementById('crFy').value);
        ci.rebar.fc = Number(document.getElementById('crFc').value);
        ci.rebar.spliceClass = document.getElementById('crSplice').value;
        ci.rebar.exposure = document.getElementById('crExp').value;
        ci.rebar.isTopBar = document.getElementById('crTop').value === '1';
        renderM6Calc(container);
      };
      ['crSize', 'crFy', 'crFc', 'crSplice', 'crExp', 'crTop'].forEach((id) => {
        document.getElementById(id).addEventListener('change', () => {
          if (id === 'crSize') {
            const defFy = Calc.REBAR_SPECS[document.getElementById('crSize').value].defaultFy;
            document.getElementById('crFy').value = String(defFy);
          }
          bindRebar();
        });
      });
    } else if (appState.calcSubTab === 'concrete') {
      const c = Calc.calcConcrete(ci.concrete);
      mount.innerHTML = `
        <section class="card">
          <div class="card-header"><h3 class="card-title">🚚 混凝土預拌車次＆抗壓試體取樣頻率計算</h3></div>
          <div class="form-row-3">
            <div class="form-group"><label>本次預定澆置量（m³）</label><input type="number" id="ccVol" step="1" min="0" value="${ci.concrete.volume_m3}"></div>
            <div class="form-group"><label>預拌車單車容積（m³）</label><input type="number" id="ccCap" step="0.5" min="1" value="${ci.concrete.truck_cap}"></div>
            <div class="form-group"><label>損耗率預估（%）</label><input type="number" id="ccWaste" step="1" min="0" value="${ci.concrete.waste_pct}"></div>
          </div>
          <div class="form-row-2">
            <div class="form-group"><label>每組試體顆數（7天+28天）</label><select id="ccCyl"><option value="4" ${ci.concrete.cylinders_per_set == 4 ? 'selected' : ''}>4 顆／組</option><option value="5" ${ci.concrete.cylinders_per_set == 5 ? 'selected' : ''}>5 顆／組</option></select></div>
            <div class="form-group"><label>混凝土強度等級</label><select id="ccFc"><option value="140" ${ci.concrete.fc == 140 ? 'selected' : ''}>140 kgf/cm²（墊層）</option><option value="210" ${ci.concrete.fc == 210 ? 'selected' : ''}>210 kgf/cm²（主結構）</option></select></div>
          </div>
          <div class="calc-result-grid">
            <div class="calc-metric"><div class="cm-label">建議叫料總量（含損耗）</div><div class="cm-val">${c.orderVol} m³</div></div>
            <div class="calc-metric"><div class="cm-label">預估預拌車次</div><div class="cm-val">${c.trucks} 車</div></div>
            <div class="calc-metric warn-box"><div class="cm-label">應取抗壓試體組數</div><div class="cm-val">${c.sets} 組（${c.totalCylinders} 顆）</div></div>
          </div>
          <div class="mt-12" style="background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font-size:13px">
            <strong>規範判定基準：</strong>每 100 m³ 取 1 組，餘數 &gt; 40 m³ 增取 1 組（未滿仍至少 1 組）。<br>
            <strong>坍度：</strong>${esc(c.slumpSpec)} ｜ <strong>氯離子：</strong>${esc(c.clSpec)}<br>
            <strong>澆置紅線：</strong>${esc(c.pourTimeLimit)}
          </div>
        </section>
      `;
      ['ccVol', 'ccCap', 'ccWaste', 'ccCyl', 'ccFc'].forEach((id) => {
        document.getElementById(id).addEventListener('change', () => {
          ci.concrete.volume_m3 = Number(document.getElementById('ccVol').value) || 0;
          ci.concrete.truck_cap = Number(document.getElementById('ccCap').value) || 6;
          ci.concrete.waste_pct = Number(document.getElementById('ccWaste').value) || 0;
          ci.concrete.cylinders_per_set = Number(document.getElementById('ccCyl').value) || 4;
          ci.concrete.fc = Number(document.getElementById('ccFc').value) || 210;
          renderM6Calc(container);
        });
      });
    } else if (appState.calcSubTab === 'anchor') {
      const a = Calc.calcAnchor(ci.anchor.size, ci.anchor.totalCount);
      mount.innerHTML = `
        <section class="card">
          <div class="card-header"><h3 class="card-title">⚓ 化學錨栓鑽孔拉拔基準＆止水帶／洩水孔檢核</h3></div>
          <div class="form-row-2">
            <div class="form-group">
              <label>錨栓規格</label>
              <select id="caSize">
                <option value="D13" ${ci.anchor.size === 'D13' ? 'selected' : ''}>D13（#4 植筋化學錨栓）</option>
                <option value="D19" ${ci.anchor.size === 'D19' ? 'selected' : ''}>D19（#6 植筋化學錨栓）</option>
              </select>
            </div>
            <div class="form-group"><label>施作總支數（估算拉拔抽驗數）</label><input type="number" id="caCnt" min="1" value="${ci.anchor.totalCount}"></div>
          </div>
          <div class="calc-result-grid">
            <div class="calc-metric warn-box"><div class="cm-label">拉拔試驗合格標準</div><div class="cm-val">≧ ${a.pullout_tf} tf/支</div></div>
            <div class="calc-metric"><div class="cm-label">建議鑽孔孔徑</div><div class="cm-val">${esc(a.drill_mm)}</div></div>
            <div class="calc-metric"><div class="cm-label">建議埋入深度</div><div class="cm-val" style="font-size:15px">${esc(a.embed_cm)}</div></div>
            <div class="calc-metric"><div class="cm-label">建議現場拉拔抽驗</div><div class="cm-val">${a.suggestedTestCount} 支</div></div>
          </div>
          <div class="mt-12" style="background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;padding:10px 12px;font-size:13px;color:#7f1d1d">
            <strong>⚠️ 勘誤保護提醒：</strong>${esc(a.typo_warning)}<br>
            <strong>清孔紅線：</strong>${esc(a.cleaningRule)}
          </div>
          <h4 class="mt-16 mb-8" style="color:var(--primary)">護岸止水帶、伸縮縫與洩水孔現場快查要點</h4>
          <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">
            ${a.waterstopChecks.map((x) => `<li>${esc(x)}</li>`).join('')}
          </ul>
        </section>
      `;
      ['caSize', 'caCnt'].forEach((id) => {
        document.getElementById(id).addEventListener('change', () => {
          ci.anchor.size = document.getElementById('caSize').value;
          ci.anchor.totalCount = Number(document.getElementById('caCnt').value) || 1;
          renderM6Calc(container);
        });
      });
    } else {
      const targetM = ci.elevationM || (stations[0] ? stations[0].m : 2061);
      const res = Calc.interpolateStation(stations, targetM);
      mount.innerHTML = `
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">📏 護岸樁號高程即時內插快查（依設計縱斷面 ${stations.length} 測站）</h3>
            <span class="badge badge-info mono">${res ? `${Calc.formatStation(res.minM)} ～ ${Calc.formatStation(res.maxM)}` : '無資料'}</span>
          </div>
          ${res ? `
            <div class="form-row-2" style="align-items:end">
              <div class="form-group">
                <label>輸入查詢樁號（例：2K+260 或直接輸入公尺數 2260）</label>
                <div style="display:flex;gap:8px">
                  <input type="text" id="staTextInput" class="mono fw-bold" value="${esc(res.sta)}">
                  <button type="button" class="btn btn-primary" id="staGoBtn">查詢</button>
                </div>
              </div>
              <div class="form-group">
                <label>拖動滑桿即時瀏覽全線高程（目前：<strong class="mono">${esc(res.sta)}</strong>｜${res.isExact ? '設計測站原值' : '線性內插區間 ' + esc(res.bracket)}）</label>
                <input type="range" id="staSlider" min="${res.minM}" max="${res.maxM}" step="1" value="${res.m}">
              </div>
            </div>

            <div class="mb-12">${Calc.buildProfileSvg(stations, res.m)}</div>

            <div class="calc-result-grid">
              <div class="calc-metric"><div class="cm-label">計畫堤頂高程</div><div class="cm-val">EL ${res.plan_crest ?? '—'} m</div></div>
              <div class="calc-metric"><div class="cm-label">現況左／右堤頂</div><div class="cm-val" style="font-size:16px">${res.l_crest ?? '—'} / ${res.r_crest ?? '—'}</div></div>
              <div class="calc-metric"><div class="cm-label">設計渠底高程</div><div class="cm-val">EL ${res.bed_design ?? '—'} m</div></div>
              <div class="calc-metric"><div class="cm-label">現況渠底高程</div><div class="cm-val">EL ${res.bed_exist ?? '—'} m</div></div>
              <div class="calc-metric warn-box"><div class="cm-label">基礎底高程 (A / B)</div><div class="cm-val" style="font-size:16px">${res.base_typeA ?? '—'} / ${res.base_typeB ?? '—'}</div></div>
              <div class="calc-metric"><div class="cm-label">左岸平台高程</div><div class="cm-val">EL ${res.l_berm ?? '—'} m</div></div>
            </div>

            <div class="grid-2 mt-12">
              <div class="baseline-item"><div class="bl-label">左岸設計護岸型式</div><div class="bl-val">${esc(res.left_type)}</div></div>
              <div class="baseline-item"><div class="bl-label">右岸設計護岸型式</div><div class="bl-val">${esc(res.right_type)}</div></div>
            </div>
          ` : '<div class="text-muted">目前案件未匯入縱斷面高程測站。</div>'}
        </section>
      `;

      if (res) {
        const updateSta = (mVal) => {
          if (mVal == null) return;
          ci.elevationM = mVal;
          renderM6Calc(container);
        };
        document.getElementById('staGoBtn').addEventListener('click', () => {
          const parsed = Calc.parseStationInput(document.getElementById('staTextInput').value);
          if (parsed == null) toast('樁號格式不正確，請輸入如 2K+260 或 2260。', 'warn');
          else updateSta(parsed);
        });
        document.getElementById('staTextInput').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); document.getElementById('staGoBtn').click(); }
        });
        document.getElementById('staSlider').addEventListener('input', (e) => {
          updateSta(Number(e.target.value));
        });
      }
    }
  }

  /* ==================== M7 查核前快速彙整中心 ==================== */
  function renderM7Audit(container) {
    const p = appState.payload;
    const m = p.meta || {};
    const insps = p.inspections || [];
    const defs = p.defects || [];
    const mats = p.material_tests || [];
    const evts = p.events || [];
    const tpls = p.checklist_templates || [];

    const openDef = getOpenDefectCount();
    const closedDef = defs.length - openDef;
    const closeRate = defs.length ? Math.round((closedDef / defs.length) * 100) : 100;
    const matPass = mats.filter((x) => x.result === '合格').length;

    // 單一真相防呆自檢
    const allTextDates = [
      ...(p.daily_logs || []).map((x) => x.record_date),
      ...insps.map((x) => x.inspect_date),
      ...defs.map((x) => x.notify_date)
    ];
    const badDates = allTextDates.filter((d) => d && !/^\d{4}-\d{2}-\d{2}$/.test(d));
    const gates = [
      {
        status: (m.project_name && m.contract_no) ? 'pass' : 'fail',
        title: '案名、契約編號與核定文號單一來源鎖定',
        detail: '全系統報表、Excel 與照片簿皆由主檔單一來源自動帶入，徹底杜絕簡報複製貼上殘留他案名稱之失誤。'
      },
      {
        status: badDates.length === 0 ? 'pass' : 'warn',
        title: '日期欄位格式化檢核（防範民國年誤植）',
        detail: badDates.length === 0 ? `已檢核 ${allTextDates.length} 筆日期欄位全數符合 YYYY-MM-DD 規範，無年份錯植。` : `發現 ${badDates.length} 筆日期格式異常，請修正。`
      },
      {
        status: openDef === 0 ? 'pass' : 'warn',
        title: `缺失閉環與件數一致性（總計 ${defs.length} 件／改善率 ${closeRate}%）`,
        detail: openDef === 0 ? '全數缺失均已複驗結案且統計數與明細 100% 一致。' : `尚有 ${openDef} 件未結案缺失（含示範演練項目），請於查核前至 M4 完成複驗結案。`
      },
      {
        status: insps.length > 0 ? 'pass' : 'warn',
        title: `施工抽查累積 ${insps.length} 次（涵蓋 ${new Set(insps.map((i) => i.form_code)).size}/${tpls.length} 類表單）`,
        detail: `其中含 ★ 檢驗停留點 ${insps.filter((i) => i.is_hold_point).length} 次；不合格項目均連動缺失追蹤編號。`
      },
      {
        status: mats.length > 0 ? 'pass' : 'warn',
        title: `材料檢試驗台帳共 ${mats.length} 筆（合格 ${matPass} 筆）`,
        detail: '每筆均具歸檔編號與會驗人員紀錄，查核委員抽問可 3 秒調閱。'
      },
      {
        status: evts.length > 0 ? 'pass' : 'warn',
        title: `技師督導、機關查核與會議紀要（${evts.length} 次）`,
        detail: `已彙整開工督導、品質查核與定期檢討紀錄；職安自主檢查累計 ${m.osh_audit_count || 0} 次（缺失 ${m.osh_fail_count || 0} 件）。`
      }
    ];

    // 抽查類別統計 SVG 長條圖
    const countMap = {};
    insps.forEach((r) => { countMap[r.form_code] = (countMap[r.form_code] || 0) + 1; });
    const maxCnt = Math.max(1, ...tpls.map((t) => countMap[t.code] || 0));

    // 缺失來源統計
    const srcCounts = {};
    defs.forEach((d) => { srcCounts[d.source_type] = (srcCounts[d.source_type] || 0) + 1; });

    container.innerHTML = `
      <section class="card" style="background:linear-gradient(135deg, #0f5132 0%, #146c43 60%, #0d9488 100%);color:#fff;border:none">
        <div class="card-header">
          <div>
            <h3 class="card-title" style="color:#fff;font-size:17px">🚀 查核前 10 秒快速彙整中心（一鍵產出正式三大件）</h3>
            <p style="margin:4px 0 0;font-size:13px;color:#d1fae5">平時手機即時記錄，查核前直接由同一份資料庫產出 A4 查核報告、7 工作表 Excel 總表與 2×2 施工照片簿，不用熬夜臨時抱佛腳。</p>
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
          <button type="button" class="btn btn-lg" style="background:#fff;color:var(--primary)" id="expAuditPdfBtn">📄 A4 查核彙整報告（預覽／PDF）</button>
          <button type="button" class="btn btn-lg" style="background:#fbbf24;color:#1c1917" id="expAuditXlsxBtn">📊 匯出 7 工作表 Excel (.xlsx)</button>
          <button type="button" class="btn btn-lg btn-ghost-light" id="expPhotoBookBtn">🖼️ A4 施工與改善照片簿（PDF）</button>
          <button type="button" class="btn btn-lg btn-ghost-light" id="expDefCsvBtn">📑 缺失總表 CSV (Excel UTF-8)</button>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">🛡️ 查核前單一真相防呆自檢（即時檢核）</h3>
          <span class="badge ${openDef === 0 ? 'badge-ok' : 'badge-warn'}">${gates.filter((g) => g.status === 'pass').length} / ${gates.length} 項亮綠燈</span>
        </div>
        <div class="check-gate-list">
          ${gates.map((g) => `
            <div class="gate-item ${g.status}">
              <div style="font-size:18px;line-height:1">${g.status === 'pass' ? '✅' : (g.status === 'warn' ? '⚠️' : '❌')}</div>
              <div>
                <div class="fw-bold" style="font-size:13.5px">${esc(g.title)}</div>
                <div class="text-muted" style="font-size:12.5px;margin-top:2px">${esc(g.detail)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header"><h3 class="card-title">📊 13 類施工抽查累積次數分布</h3></div>
          <div style="display:flex;flex-direction:column;gap:6px">
            ${tpls.map((t) => {
              const cnt = countMap[t.code] || 0;
              const pct = Math.round((cnt / maxCnt) * 100);
              return `
                <div style="display:grid;grid-template-columns:138px 1fr 38px;align-items:center;gap:8px;font-size:12px">
                  <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(t.name)}"><strong class="mono">${esc(t.code)}</strong> ${esc(t.name.replace(/施工抽查表|檢核表/g, ''))}</div>
                  <div style="background:#e5ece8;height:14px;border-radius:4px;overflow:hidden">
                    <div style="height:100%;width:${pct}%;background:${cnt > 0 ? 'linear-gradient(90deg,#0f5132,#14b8a6)' : 'transparent'}"></div>
                  </div>
                  <div class="mono text-right fw-bold">${cnt}</div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-header"><h3 class="card-title">📈 工程進度＆缺失改善率視覺總覽</h3></div>
          <div style="display:flex;flex-direction:column;gap:12px">
            ${[
              ['預定施工進度', m.planned_progress_pct || 0, '#64748b'],
              ['實際施工進度', m.actual_progress_pct || 0, '#0f5132'],
              ['估驗計價進度', m.billed_progress_pct || 0, '#0284c7'],
              ['缺失複驗結案率', closeRate, closeRate === 100 ? '#16a34a' : '#d97706']
            ].map(([lbl, val, col]) => `
              <div>
                <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700">
                  <span>${lbl}</span><span class="mono">${val}%</span>
                </div>
                <div style="background:#e5ece8;height:12px;border-radius:999px;overflow:hidden;margin-top:4px">
                  <div style="height:100%;width:${Math.min(100, val)}%;background:${col}"></div>
                </div>
              </div>
            `).join('')}
          </div>

          <h4 class="mt-16 mb-8" style="font-size:13px;color:var(--primary)">缺失來源組成</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${Object.entries(srcCounts).map(([k, v]) => `<span class="badge badge-neutral">${esc(k)}：<strong>${v}</strong> 件</span>`).join('')}
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">🏛️ 技師督導、機關查核與重大會議紀要（${evts.length} 筆）</h3>
          <button type="button" class="btn btn-primary btn-sm" id="newEventBtn">＋ 登錄督導／會議紀要</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>日期</th><th>類別</th><th>出席人員</th><th>紀要重點與指示事項</th><th>狀態</th><th>照片</th></tr></thead>
            <tbody>
              ${[...evts].reverse().map((e) => `
                <tr>
                  <td class="mono" style="white-space:nowrap">${esc(e.event_date)}</td>
                  <td><span class="badge badge-info">${esc(e.event_type)}</span></td>
                  <td style="font-size:12.5px">${esc(e.attendees)}</td>
                  <td>
                    <div>${esc(e.summary)}</div>
                    ${e.instructions ? `<div class="text-muted" style="font-size:12px;margin-top:3px">📌 指示：${esc(e.instructions)}</div>` : ''}
                  </td>
                  <td><span class="badge ${e.status === '已完成' ? 'badge-ok' : 'badge-warn'}">${esc(e.status)}</span></td>
                  <td>${e.photo ? `<button type="button" class="btn btn-sm btn-outline evt-photo-btn" data-url="${esc(e.photo)}" data-cap="${esc(e.event_date + ' ' + e.event_type)}">看照</button>` : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById('expAuditPdfBtn').addEventListener('click', () => {
      openPrintPreview('工程監造查核前快速彙整報告', Export.buildAuditSummaryHtml(appState.payload));
    });
    document.getElementById('expPhotoBookBtn').addEventListener('click', () => {
      openPrintPreview('工程監造與缺失改善施工照片簿', Export.buildPhotoBookHtml(appState.payload));
    });
    document.getElementById('expAuditXlsxBtn').addEventListener('click', () => {
      const fn = Export.exportAuditXlsx(appState.payload);
      toast(`已下載 7 工作表 Excel 檔案：${fn}`, 'ok');
    });
    document.getElementById('expDefCsvBtn').addEventListener('click', () => {
      const sheets = Export.buildAuditWorkbookSheets(appState.payload);
      const defSheet = sheets[4];
      Export.exportCsvUtf8Bom(defSheet.rows[0], defSheet.rows.slice(1), `缺失追蹤總表_${todayStr()}.csv`);
      toast('已下載 UTF-8-BOM CSV（Excel 開啟零亂碼）！', 'ok');
    });
    document.getElementById('newEventBtn').addEventListener('click', openNewEventModal);
    container.querySelectorAll('.evt-photo-btn').forEach((b) => {
      b.addEventListener('click', () => openLightbox(b.dataset.url, b.dataset.cap));
    });
  }

  function openNewEventModal() {
    openModal('登錄技師督導／機關查核／會議紀要', `
      <form id="evtForm">
        <div class="form-row-3">
          <div class="form-group"><label>日期</label><input type="date" id="evDate" value="${todayStr()}" required></div>
          <div class="form-group"><label>事件類別</label><select id="evType"><option>技師督導</option><option>機關督導</option><option>品質查核</option><option>工務會議</option><option>現地會勘</option></select></div>
          <div class="form-group"><label>辦理狀態</label><select id="evStatus"><option>已完成</option><option>追蹤中</option></select></div>
        </div>
        <div class="form-group"><label>出席人員</label><input type="text" id="evAtt" placeholder="填寫與會單位或人員" required></div>
        <div class="form-group"><label>紀要重點</label><textarea id="evSum" rows="2" required></textarea></div>
        <div class="form-group"><label>重要指示與追蹤事項</label><textarea id="evIns" rows="2"></textarea></div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-outline" id="cancelEvBtn">取消</button>
          <button type="submit" class="btn btn-primary">存檔並同步</button>
        </div>
      </form>
    `);
    document.getElementById('cancelEvBtn').addEventListener('click', closeModal);
    document.getElementById('evtForm').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const rec = {
        id: 'EVT-' + String((appState.payload.events || []).length + 1).padStart(2, '0'),
        event_date: document.getElementById('evDate').value,
        event_type: document.getElementById('evType').value,
        attendees: document.getElementById('evAtt').value.trim(),
        summary: document.getElementById('evSum').value.trim(),
        instructions: document.getElementById('evIns').value.trim(),
        status: document.getElementById('evStatus').value,
        photo: '',
        recorded_by: API.state.role
      };
      const out = await API.mutate('save_event', rec);
      if (out.synced && out.res.payload) appState.payload = out.res.payload;
      else appState.payload.events.push(rec);
      updateSyncStatusUi(!out.synced);
      closeModal();
      toast(`已登錄督導／會議紀要 ${rec.id}！`, 'ok');
      renderCurrentModule();
    });
  }

  /* ==================== 全域事件綁定與啟動 ==================== */
  function bindGlobalEvents() {
    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
      if (e.target.id === 'modalOverlay') closeModal();
    });

    document.getElementById('lbClose').addEventListener('click', closeLightbox);
    document.getElementById('lbZoomIn').addEventListener('click', () => {
      appState.lightboxScale = Math.min(3.2, +(appState.lightboxScale * 1.25).toFixed(2));
      document.getElementById('lightboxImg').style.transform = `scale(${appState.lightboxScale})`;
    });
    document.getElementById('lbZoomOut').addEventListener('click', () => {
      appState.lightboxScale = Math.max(0.5, +(appState.lightboxScale / 1.25).toFixed(2));
      document.getElementById('lightboxImg').style.transform = `scale(${appState.lightboxScale})`;
    });
    document.getElementById('lbReset').addEventListener('click', () => {
      appState.lightboxScale = 1;
      document.getElementById('lightboxImg').style.transform = 'scale(1)';
    });

    document.getElementById('closePrintBtn').addEventListener('click', closePrintPreview);
    document.getElementById('doPrintBtn').addEventListener('click', () => window.print());

    document.getElementById('sidebarSyncBtn').addEventListener('click', doSyncNow);
    document.getElementById('topbarSyncBtn').addEventListener('click', doSyncNow);
    document.getElementById('queueSyncBtn').addEventListener('click', doSyncNow);
    document.getElementById('sidebarLogoutBtn').addEventListener('click', doLogout);
    document.getElementById('topbarLogoutBtn').addEventListener('click', doLogout);

    window.addEventListener('online', () => {
      toast('偵測到網路恢復，可點選「同步」上傳離線暫存資料。', 'ok');
      updateSyncStatusUi(false);
    });
    window.addEventListener('offline', () => {
      toast('網路已中斷：已自動切換為離線模式，計算與查詢不受影響，填報將暫存於佇列。', 'warn');
      updateSyncStatusUi(true);
    });

    // 註冊 Service Worker（離線 PWA 支援）
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents();
    initLockScreen();
  });
})(window);
