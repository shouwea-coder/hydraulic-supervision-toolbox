/**
 * calculators.js — M6 水利工程現場四合一離線計算工具
 * 涵蓋：1.鋼筋伸展／搭接／保護層  2.混凝土試體頻率與車次  3.化學錨栓與止水洩水檢核  4.護岸樁號高程線性內插
 */
(function (global) {
  'use strict';

  const REBAR_SPECS = {
    '#3': { db_mm: 9.53, area_cm2: 0.713, wt_kg_m: 0.560, defaultFy: 2800 },
    '#4': { db_mm: 12.70, area_cm2: 1.267, wt_kg_m: 0.994, defaultFy: 2800 },
    '#5': { db_mm: 15.88, area_cm2: 1.986, wt_kg_m: 1.560, defaultFy: 2800 },
    '#6': { db_mm: 19.05, area_cm2: 2.865, wt_kg_m: 2.250, defaultFy: 4200 },
    '#7': { db_mm: 22.23, area_cm2: 3.871, wt_kg_m: 3.040, defaultFy: 4200 },
    '#8': { db_mm: 25.40, area_cm2: 5.067, wt_kg_m: 3.980, defaultFy: 4200 },
    '#9': { db_mm: 28.65, area_cm2: 6.469, wt_kg_m: 5.080, defaultFy: 4200 }
  };

  /**
   * 1. 鋼筋搭接／伸展／彎鉤／保護層計算（參照內政部混凝土工程設計規範簡化公式與水利工程慣例）
   */
  function calcRebar({ size = '#5', fy = 2800, fc = 210, spliceClass = 'B', exposure = 'water_soil', isTopBar = false }) {
    const spec = REBAR_SPECS[size] || REBAR_SPECS['#5'];
    const db_cm = spec.db_mm / 10;
    const isSmallBar = ['#3', '#4', '#5', '#6'].includes(size);
    const psiT = isTopBar ? 1.3 : 1.0;

    // 簡化受拉伸展長度 ld (cm)：#6以下 0.15*fy*psiT / sqrt(fc) * db；#7以上 0.19*fy*psiT / sqrt(fc) * db
    const coeff = isSmallBar ? 0.15 : 0.19;
    let ld_cm = (coeff * fy * psiT / Math.sqrt(fc)) * db_cm;
    ld_cm = Math.max(30, Math.ceil(ld_cm));

    // 甲級搭接 1.0*ld，乙級搭接 1.3*ld（最低 30cm）
    const spliceFactor = spliceClass === 'A' ? 1.0 : 1.3;
    const lap_cm = Math.max(30, Math.ceil(ld_cm * spliceFactor));

    // 90 度標準彎鉤伸展長度 ldh 與彎鉤直段 (12db)
    const hook90_tail_cm = Math.ceil(12 * db_cm);
    const ldh_cm = Math.max(15, Math.ceil((0.075 * fy / Math.sqrt(fc)) * db_cm));

    // 水利工程保護層（水土接觸 7.5cm + 施工容許 0.6cm = 8.1cm；一般暴露 5.0cm + 0.6cm = 5.6cm）
    let coverBase = 5.0;
    let coverNote = '一般空氣暴露面（標準規定 5.0 cm + 容許 6 mm）';
    if (exposure === 'water_soil') {
      coverBase = 7.5;
      coverNote = '經常與水及土壤接觸面（強制 7.5 cm + 容許 6 mm = 8.1 cm，墊塊務必確實固定）';
    } else if (exposure === 'earth_cast') {
      coverBase = 7.5;
      coverNote = '直接澆置於土壤／不整修地層（至少 7.5 cm，現場建議預留至 8.1 cm）';
    }
    const coverTotal = +(coverBase + 0.6).toFixed(1);

    return {
      size,
      db_mm: spec.db_mm,
      area_cm2: spec.area_cm2,
      wt_kg_m: spec.wt_kg_m,
      fy,
      fc,
      ld_cm,
      lap_cm,
      ldh_cm,
      hook90_tail_cm,
      coverBase,
      coverTotal,
      coverNote,
      gradeWarning: (['#3', '#4', '#5'].includes(size) && fy > 2800)
        ? '提示：#3～#5 一般設計採 CNS 560 SD280W（2800 kgf/cm²），請核對設計圖說。'
        : '符合 CNS 560 可銲鋼筋慣例；現場嚴禁使用再生料與水淬鋼筋。'
    };
  }

  /**
   * 2. 混凝土預拌車次與抗壓試體頻率計算
   * 規範：每 100 m³ 取 1 組，餘數超過 40 m³ 增取 1 組；每次澆置至少 1 組（常見 1 組含 4 顆或 5 顆，供 7 天與 28 天抗壓）。
   */
  function calcConcrete({ volume_m3 = 85, truck_cap = 6, waste_pct = 5, cylinders_per_set = 4, fc = 210 }) {
    const vol = Math.max(0, Number(volume_m3) || 0);
    const cap = Math.max(1, Number(truck_cap) || 6);
    const waste = Math.max(0, Number(waste_pct) || 0);
    const orderVol = +(vol * (1 + waste / 100)).toFixed(1);
    const trucks = orderVol > 0 ? Math.ceil(orderVol / cap) : 0;

    let sets = 0;
    if (vol > 0) {
      const base = Math.floor(vol / 100);
      const rem = vol % 100;
      sets = base + (rem > 40 ? 1 : 0);
      if (sets < 1) sets = 1;
    }
    const totalCylinders = sets * cylinders_per_set;

    const slumpSpec = fc <= 140 ? '15 ± 4.0 cm' : '15 ± 3.8 cm（以核定配比為準）';
    const clSpec = fc >= 210 ? '≦ 0.15 kg/m³（鋼筋混凝土）' : '≦ 0.15 kg/m³（依契約標準）';

    return {
      volume_m3: vol,
      orderVol,
      trucks,
      sets,
      totalCylinders,
      slumpSpec,
      clSpec,
      pourTimeLimit: '拌合加水起至完成澆置原則不超過 90 分鐘；自由落距 ≦ 1.5 m。'
    };
  }

  /**
   * 3. 化學錨栓鑽孔拉拔與止水帶／洩水孔檢核
   */
  const ANCHOR_SPECS = {
    D13: {
      rebar: '#4 (D13)',
      drill_mm: '16 mm',
      embed_cm: '15 ~ 20 cm（依設計斷面圖說確認）',
      pullout_tf: 2.845,
      typo_warning: '核對基準為 2.845 tf/支（提醒：抽查表常見小數點漏印為 2845 tf 之誤植，現場請以此正確數值判定）。'
    },
    D19: {
      rebar: '#6 (D19)',
      drill_mm: '22 ~ 24 mm',
      embed_cm: '25 ~ 30 cm（依設計斷面圖說確認）',
      pullout_tf: 4.458,
      typo_warning: '核對基準為 4.458 tf/支（提醒：抽查表常見小數點漏印為 4458 tf 之誤植，現場請以此正確數值判定）。'
    }
  };

  function calcAnchor(size = 'D19', totalCount = 120) {
    const spec = ANCHOR_SPECS[size] || ANCHOR_SPECS.D19;
    const cnt = Math.max(1, Number(totalCount) || 1);
    // 常見拉拔抽驗頻率：每 500 支或未滿 500 支至少抽驗 3 支（或依比例 1% 且不少於 3 支）
    const testCount = Math.max(3, Math.ceil(cnt / 100));
    return {
      size,
      ...spec,
      totalCount: cnt,
      suggestedTestCount: testCount,
      cleaningRule: '鑽孔後須確實執行「二吹二刷一吹」清孔，孔內無積水與粉塵後方可注膠植筋。',
      waterstopChecks: [
        'PVC 止水帶：寬度與中心球位置須對齊伸縮縫，每 30 cm 以專用夾具固定，嚴禁鐵釘穿刺止水本體。',
        '伸縮縫填縫板：間距 20 m（依單元切縫），材質厚度平貼無脫落，表面倒角 2×2 cm。',
        'HDPE 洩水孔：管徑 Φ75 mm、交錯排列，坡度朝向河道（約 1%~2%），背面確實包覆不織布與透水濾層。'
      ]
    };
  }

  /**
   * 4. 護岸樁號高程線性內插（依後端載入之縱斷面測點陣列）
   */
  function parseStationInput(input) {
    if (typeof input === 'number' && !isNaN(input)) return input;
    const str = String(input || '').trim().toUpperCase().replace(/\s+/g, '');
    const m1 = str.match(/^(\d+)K\+(\d+(?:\.\d+)?)$/);
    if (m1) return parseInt(m1[1], 10) * 1000 + parseFloat(m1[2]);
    const num = parseFloat(str);
    return isNaN(num) ? null : num;
  }

  function formatStation(m) {
    const km = Math.floor(m / 1000);
    const rem = m - km * 1000;
    const remStr = Number.isInteger(rem) ? String(rem).padStart(3, '0') : rem.toFixed(1).padStart(5, '0');
    return `${km}K+${remStr}`;
  }

  function interpolateStation(stations, targetM) {
    if (!Array.isArray(stations) || !stations.length) return null;
    const sorted = [...stations].sort((a, b) => a.m - b.m);
    const minM = sorted[0].m;
    const maxM = sorted[sorted.length - 1].m;
    const clamped = Math.max(minM, Math.min(maxM, targetM));

    let lo = sorted[0];
    let hi = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (clamped >= sorted[i].m && clamped <= sorted[i + 1].m) {
        lo = sorted[i];
        hi = sorted[i + 1];
        break;
      }
    }

    const ratio = hi.m === lo.m ? 0 : (clamped - lo.m) / (hi.m - lo.m);
    const lerp = (k) => {
      const a = lo[k];
      const b = hi[k];
      if (a == null && b == null) return null;
      if (a == null) return b;
      if (b == null) return a;
      return +(a + (b - a) * ratio).toFixed(2);
    };

    const exact = Math.abs(clamped - lo.m) < 0.01 ? lo : (Math.abs(clamped - hi.m) < 0.01 ? hi : null);
    const refPt = ratio < 0.5 ? lo : hi;

    return {
      m: +clamped.toFixed(1),
      sta: formatStation(clamped),
      outOfRange: targetM < minM || targetM > maxM,
      isExact: !!exact,
      bracket: exact ? exact.sta : `${lo.sta} ～ ${hi.sta}`,
      plan_crest: lerp('plan_crest'),
      l_crest: lerp('l_crest'),
      r_crest: lerp('r_crest'),
      l_berm: lerp('l_berm'),
      bed_design: lerp('bed_design'),
      bed_exist: lerp('bed_exist'),
      base_typeA: lerp('base_typeA'),
      base_typeB: lerp('base_typeB'),
      left_type: refPt.left_type || '—',
      right_type: refPt.right_type || '—',
      minM,
      maxM
    };
  }

  /**
   * 繪製縱斷面高程 SVG 剖面圖
   */
  function buildProfileSvg(stations, activeM) {
    if (!Array.isArray(stations) || stations.length < 2) {
      return '<div class="text-muted">尚無縱斷面高程資料</div>';
    }
    const sorted = [...stations].sort((a, b) => a.m - b.m);
    const W = 680;
    const H = 220;
    const pad = { l: 48, r: 18, t: 18, b: 30 };
    const minM = sorted[0].m;
    const maxM = sorted[sorted.length - 1].m;

    const allVals = [];
    sorted.forEach((s) => {
      ['plan_crest', 'l_crest', 'r_crest', 'bed_design', 'bed_exist'].forEach((k) => {
        if (typeof s[k] === 'number') allVals.push(s[k]);
      });
    });
    const minY = Math.floor(Math.min(...allVals) - 0.8);
    const maxY = Math.ceil(Math.max(...allVals) + 0.8);

    const sx = (m) => pad.l + ((m - minM) / (maxM - minM)) * (W - pad.l - pad.r);
    const sy = (v) => pad.t + (1 - (v - minY) / (maxY - minY)) * (H - pad.t - pad.b);

    const pathFor = (key) => {
      const pts = sorted.filter((s) => typeof s[key] === 'number').map((s) => `${sx(s.m).toFixed(1)},${sy(s[key]).toFixed(1)}`);
      return pts.length ? `M ${pts.join(' L ')}` : '';
    };

    const yTicks = [];
    for (let y = minY; y <= maxY; y += 2) {
      const py = sy(y).toFixed(1);
      yTicks.push(`<line x1="${pad.l}" y1="${py}" x2="${W - pad.r}" y2="${py}" stroke="#e2e8f0" stroke-width="1"/>`);
      yTicks.push(`<text x="${pad.l - 6}" y="${Number(py) + 4}" text-anchor="end" font-size="10" fill="#64748b">${y}m</text>`);
    }

    const xTicks = [sorted[0], sorted[Math.floor(sorted.length / 3)], sorted[Math.floor((sorted.length * 2) / 3)], sorted[sorted.length - 1]].map((s) => {
      const px = sx(s.m).toFixed(1);
      return `<text x="${px}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#475569">${s.sta}</text>`;
    });

    const markerX = sx(Math.max(minM, Math.min(maxM, activeM))).toFixed(1);

    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;background:#f8fafc;border-radius:8px;border:1px solid #d7e2dc">
        ${yTicks.join('')}
        ${xTicks.join('')}
        <path d="${pathFor('l_crest')}" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="4 3"/>
        <path d="${pathFor('plan_crest')}" fill="none" stroke="#0f5132" stroke-width="2.4"/>
        <path d="${pathFor('bed_exist')}" fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="3 3"/>
        <path d="${pathFor('bed_design')}" fill="none" stroke="#0284c7" stroke-width="2.4"/>
        <line x1="${markerX}" y1="${pad.t}" x2="${markerX}" y2="${H - pad.b}" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 2"/>
        <circle cx="${markerX}" cy="${pad.t + 6}" r="4.5" fill="#dc2626"/>
        <g font-size="10.5" font-weight="600">
          <rect x="${pad.l + 8}" y="6" width="10" height="3" fill="#0f5132"/><text x="${pad.l + 22}" y="11" fill="#0f5132">計畫堤頂</text>
          <rect x="${pad.l + 82}" y="6" width="10" height="3" fill="#94a3b8"/><text x="${pad.l + 96}" y="11" fill="#64748b">現況左堤頂</text>
          <rect x="${pad.l + 170}" y="6" width="10" height="3" fill="#0284c7"/><text x="${pad.l + 184}" y="11" fill="#0284c7">設計渠底</text>
          <rect x="${pad.l + 244}" y="6" width="10" height="3" fill="#d97706"/><text x="${pad.l + 258}" y="11" fill="#b45309">現況渠底</text>
          <rect x="${pad.l + 318}" y="6" width="10" height="3" fill="#dc2626"/><text x="${pad.l + 332}" y="11" fill="#dc2626">查詢樁號</text>
        </g>
      </svg>
    `;
  }

  global.ToolboxCalc = {
    REBAR_SPECS,
    ANCHOR_SPECS,
    calcRebar,
    calcConcrete,
    calcAnchor,
    parseStationInput,
    formatStation,
    interpolateStation,
    buildProfileSvg
  };
})(window);
