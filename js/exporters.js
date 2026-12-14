/**
 * exporters.js — 零依賴多工作表 Excel (.xlsx)、UTF-8-BOM CSV 與 A4 正式查核報表／照片簿匯出模組
 */
(function (global) {
  'use strict';

  function escHtml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function imgAttrsForExport(url) {
    const api = global.ToolboxAPI;
    if (api && api.isGdriveUrl && api.isGdriveUrl(url)) {
      const cached = api.getCachedAsset(url);
      if (cached) return `src="${escHtml(cached)}"`;
      return `src="${escHtml(api.PLACEHOLDER_SVG)}" data-gdrive="${escHtml(url)}"`;
    }
    return `src="${escHtml(url || '')}"`;
  }

  function escXml(v) {
    return String(v == null ? '' : v)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function fmtMoney(n) {
    const num = Number(n);
    return isNaN(num) ? '—' : num.toLocaleString('zh-TW');
  }

  function todayStamp() {
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  }

  /* ==================== 1. 零依賴標準 OOXML .xlsx 建構器 ==================== */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function colLetter(idx0) {
    let n = idx0 + 1;
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function buildWorksheetXml(rows, colWidths) {
    const colsXml = colWidths && colWidths.length
      ? '<cols>' + colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>'
      : '';

    const rowXmls = rows.map((row, rIdx) => {
      const rNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const cells = row.map((val, cIdx) => {
        const ref = colLetter(cIdx) + rNum;
        const styleAttr = isHeader ? ' s="1"' : ' s="2"';
        if (typeof val === 'number' && isFinite(val) && !isHeader) {
          return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escXml(val)}</t></is></c>`;
      }).join('');
      return `<row r="${rNum}">${cells}</row>`;
    }).join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      colsXml +
      `<sheetData>${rowXmls}</sheetData>` +
      `</worksheet>`;
  }

  function createZipStore(files) {
    const encoder = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    files.forEach((f) => {
      const nameBytes = encoder.encode(f.name);
      const dataBytes = typeof f.content === 'string' ? encoder.encode(f.content) : f.content;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);      // version needed
      lv.setUint16(6, 0x0800, true);  // UTF-8 filename flag
      lv.setUint16(8, 0, true);       // compression = STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localChunks.push(lh, dataBytes);

      // Central Directory Header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralChunks.push(ch);
      offset += lh.length + dataBytes.length;
    });

    const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of localChunks) { out.set(c, pos); pos += c.length; }
    for (const c of centralChunks) { out.set(c, pos); pos += c.length; }
    out.set(eocd, pos);
    return out;
  }

  function buildXlsxBytes(sheets) {
    const contentTypesOverrides = sheets.map((_, i) =>
      `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join('');

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      contentTypesOverrides +
      `</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`;

    const sheetNodes = sheets.map((s, i) => {
      const safeName = escXml(String(s.name).replace(/[:\\/?*\[\]]/g, '_').slice(0, 31));
      return `<sheet name="${safeName}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
    }).join('');

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>${sheetNodes}</sheets></workbook>`;

    const wbRelsItems = sheets.map((_, i) =>
      `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    ).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;

    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRelsItems}</Relationships>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2">` +
      `<font><sz val="11"/><name val="Microsoft JhengHei"/></font>` +
      `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font>` +
      `</fonts>` +
      `<fills count="3">` +
      `<fill><patternFill patternType="none"/></fill>` +
      `<fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FF0F5132"/><bgColor indexed="64"/></patternFill></fill>` +
      `</fills>` +
      `<borders count="2">` +
      `<border><left/><right/><top/><bottom/><diagonal/></border>` +
      `<border><left style="thin"><color rgb="FFD1D5DB"/></left><right style="thin"><color rgb="FFD1D5DB"/></right><top style="thin"><color rgb="FFD1D5DB"/></top><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>` +
      `</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="3">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
      `</cellXfs>` +
      `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
      `</styleSheet>`;

    const zipEntries = [
      { name: '[Content_Types].xml', content: contentTypes },
      { name: '_rels/.rels', content: rootRels },
      { name: 'xl/workbook.xml', content: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
      { name: 'xl/styles.xml', content: stylesXml }
    ];

    sheets.forEach((s, i) => {
      zipEntries.push({
        name: `xl/worksheets/sheet${i + 1}.xml`,
        content: buildWorksheetXml(s.rows, s.widths)
      });
    });

    return createZipStore(zipEntries);
  }

  function buildAuditWorkbookSheets(payload) {
    const m = payload.meta || {};
    const daily = payload.daily_logs || [];
    const insps = payload.inspections || [];
    const mats = payload.material_tests || [];
    const defs = payload.defects || [];
    const evts = payload.events || [];
    const pins = payload.map_pins || [];

    const closedDef = defs.filter((d) => d.status === '已結案').length;
    const openDef = defs.length - closedDef;

    const overviewRows = [
      ['項目類別', '欄位名稱', '內容數值'],
      ['基本資料', '工程名稱', m.project_name || ''],
      ['基本資料', '契約編號', m.contract_no || ''],
      ['基本資料', '主辦機關', m.agency_name || ''],
      ['基本資料', '設計監造單位', m.company_name || ''],
      ['基本資料', '承攬廠商', m.contractor_name || ''],
      ['經費與工期', '預算金額（元）', Number(m.budget_amount) || 0],
      ['經費與工期', '契約金額（元）', Number(m.contract_amount) || 0],
      ['經費與工期', '結算金額（元）', Number(m.final_amount) || 0],
      ['經費與工期', '開工日期', m.start_date || ''],
      ['經費與工期', '預定竣工日期', m.planned_end_date || ''],
      ['經費與工期', '實際竣工日期', m.actual_end_date || ''],
      ['進度基準', '查核基準日', m.audit_snapshot_date || ''],
      ['進度基準', '預定進度（%）', Number(m.planned_progress_pct) || 0],
      ['進度基準', '實際進度（%）', Number(m.actual_progress_pct) || 0],
      ['進度基準', '估驗計價（%）', Number(m.billed_progress_pct) || 0],
      ['即時統計', '監造日報累積筆數', daily.length],
      ['即時統計', '施工抽查累積筆數', insps.length],
      ['即時統計', '材料檢試驗筆數', mats.length],
      ['即時統計', '缺失總數 / 已結案 / 未結案', `${defs.length} / ${closedDef} / ${openDef}`],
      ['即時統計', '技師督導與會議紀要筆數', evts.length]
    ];

    const dailyRows = [
      ['日報編號', '日期', '上午天候', '下午天候', '出工總人數', '施工樁號區間', '主要機具', '施工進度與監造要點', '問題與協調事項', '最後維護者', '更新時間'],
      ...daily.map((d) => [
        d.id, d.record_date, d.weather_am, d.weather_pm,
        (d.workers || []).reduce((s, w) => s + (Number(w.count) || 0), 0),
        d.station_range, d.machines, d.work_summary, d.issues || '', d.updated_by || d.created_by || '', d.updated_at || ''
      ])
    ];

    const inspRows = [
      ['抽查編號', '表單代碼', '抽查表名稱', '抽查日期', '施工階段', '停留點', '施工位置／樁號', '合格項', '不合格項', '不適用項', '綜合判定', '關聯缺失', '備註', '抽查人'],
      ...insps.map((r) => [
        r.id, r.form_code, r.form_name, r.inspect_date, r.stage,
        r.is_hold_point ? '★停留點' : '一般', r.station_location,
        Number(r.pass_count) || 0, Number(r.fail_count) || 0, Number(r.na_count) || 0,
        r.overall_result, r.linked_defect_id || '', r.note || '', r.inspector || ''
      ])
    ];

    const matRows = [
      ['編號', '契約項次', '材料名稱', '進場日期', '進場數量', '單位', '抽驗日期', '抽驗組數', '判定結果', '報告歸檔號', '會驗人員', '備註'],
      ...mats.map((r) => [
        r.id, r.contract_item, r.material_name, r.delivery_date,
        Number(r.batch_qty) || 0, r.unit, r.sample_date,
        `${r.sample_qty || ''} ${r.sample_unit || ''}`.trim(),
        r.result, r.archive_no || '', r.witnesses || '', r.note || ''
      ])
    ];

    const defRows = [
      ['缺失編號', '來源類別', '來源單號', '樁號', '位置', '缺失內容說明', '嚴重度', '通知日期', '限改日期', '承商改善對策', '改善完成日', '複驗結案日', '狀態', '責任人員', '複驗人員'],
      ...defs.map((d) => [
        d.id, d.source_type, d.source_ref_id || '', d.station || '', d.location || '',
        d.issue_desc || '', d.severity || '', d.notify_date || '', d.due_date || '',
        d.improve_measure || '', d.improve_date || '', d.verify_date || '',
        d.status || '', d.owner || '', d.verifier || ''
      ])
    ];

    const evtRows = [
      ['編號', '日期', '類別', '出席人員', '紀要重點', '重要指示事項', '辦理狀態', '紀錄角色'],
      ...evts.map((e) => [
        e.id, e.event_date, e.event_type, e.attendees, e.summary, e.instructions || '', e.status || '', e.recorded_by || ''
      ])
    ];

    const pinRows = [
      ['標記編號', '樁號', '位置／岸別', '分類', '標題', '現況說明', '狀態', '關聯紀錄', '標註者'],
      ...pins.map((p) => [
        p.id, p.station, p.bank_side, p.category, p.title, p.description, p.status, p.linked_record_id || '', p.created_by || ''
      ])
    ];

    return [
      { name: '01_案件總覽與進度', rows: overviewRows, widths: [16, 26, 48] },
      { name: '02_監造日報', rows: dailyRows, widths: [15, 13, 10, 10, 11, 22, 26, 42, 30, 16, 19] },
      { name: '03_施工抽查台帳', rows: inspRows, widths: [15, 10, 24, 13, 10, 10, 26, 9, 9, 9, 10, 13, 28, 16] },
      { name: '04_材料檢試驗', rows: matRows, widths: [11, 11, 30, 13, 11, 8, 13, 13, 10, 16, 18, 28] },
      { name: '05_缺失改善追蹤', rows: defRows, widths: [12, 12, 13, 11, 22, 38, 9, 12, 12, 34, 12, 12, 10, 18, 16] },
      { name: '06_督導與會議紀要', rows: evtRows, widths: [10, 13, 13, 28, 42, 36, 11, 16] },
      { name: '07_工區標記清單', rows: pinRows, widths: [11, 11, 18, 12, 28, 38, 10, 14, 16] }
    ];
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 800);
  }

  function exportAuditXlsx(payload) {
    const sheets = buildAuditWorkbookSheets(payload);
    const bytes = buildXlsxBytes(sheets);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const code = (payload.meta && payload.meta.project_code) ? payload.meta.project_code : 'PROJECT';
    const filename = `${todayStamp()}_${code}_監造查核彙整總表.xlsx`;
    downloadBlob(blob, filename);
    return filename;
  }

  function exportCsvUtf8Bom(headers, rows, filename) {
    const escCsv = (v) => {
      const s = String(v == null ? '' : v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.map(escCsv).join(','), ...rows.map((r) => r.map(escCsv).join(','))];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, filename);
  }

  /* ==================== 2. A4 正式列印報表 HTML 建構器 ==================== */
  function buildAuditSummaryHtml(payload) {
    const m = payload.meta || {};
    const ds = m.design_standards || {};
    const insps = payload.inspections || [];
    const defs = payload.defects || [];
    const mats = payload.material_tests || [];
    const evts = payload.events || [];
    const tpls = payload.checklist_templates || [];

    const countByCode = {};
    insps.forEach((r) => { countByCode[r.form_code] = (countByCode[r.form_code] || 0) + 1; });
    const failInsps = insps.filter((r) => r.overall_result !== '合格').length;
    const closedDef = defs.filter((d) => d.status === '已結案').length;
    const closeRate = defs.length ? Math.round((closedDef / defs.length) * 100) : 100;

    return `
      <div class="a4-doc">
        <h1>工程監造查核前快速彙整報告</h1>
        <div class="a4-sub">${escHtml(m.project_name)} ｜ 契約編號：${escHtml(m.contract_no)} ｜ 產製時間：${escHtml(new Date().toLocaleString('zh-TW'))}</div>

        <h2>一、工程基本資料與進度概況</h2>
        <table>
          <tr><th style="width:18%">主辦機關</th><td style="width:32%">${escHtml(m.agency_name)}</td><th style="width:18%">設計監造單位</th><td>${escHtml(m.company_name)}</td></tr>
          <tr><th>承攬廠商</th><td>${escHtml(m.contractor_name)}</td><th>工程地點</th><td>${escHtml(m.location)}</td></tr>
          <tr><th>契約金額</th><td>新臺幣 ${fmtMoney(m.contract_amount)} 元</td><th>結算／預算金額</th><td>結算 ${fmtMoney(m.final_amount)} 元（預算 ${fmtMoney(m.budget_amount)} 元）</td></tr>
          <tr><th>工期與履約</th><td>開工 ${escHtml(m.start_date)} ／ 預定竣工 ${escHtml(m.planned_end_date)}</td><th>進度基準（${escHtml(m.audit_snapshot_date)}）</th><td>預定 ${m.planned_progress_pct}% ／ 實際 ${m.actual_progress_pct}% ／ 估驗 ${m.billed_progress_pct}%</td></tr>
        </table>

        <h2>二、核定計畫與設計基準摘要</h2>
        <table>
          <thead><tr><th>書圖／計畫名稱</th><th>核定日期</th><th>核定文號</th></tr></thead>
          <tbody>
            ${(m.approvals || []).map((a) => `<tr><td>${escHtml(a.item)}</td><td>${escHtml(a.date)}</td><td>${escHtml(a.doc_no)}</td></tr>`).join('')}
          </tbody>
        </table>
        <table>
          <tr><th style="width:22%">保護標準</th><td>${escHtml(ds.flood_return_period)}；${escHtml(ds.crest_rule)}</td></tr>
          <tr><th>鋼筋與保護層</th><td>${escHtml(ds.rebar_spec)}；${escHtml(ds.cover_spec)}</td></tr>
        </table>

        <h2>三、施工抽查與檢試驗執行統計（共 ${insps.length} 次抽查、${mats.length} 筆檢試驗）</h2>
        <table>
          <thead><tr><th>表單代碼</th><th>施工抽查表名稱</th><th>依據</th><th>累積抽查次數</th></tr></thead>
          <tbody>
            ${tpls.map((t) => `<tr><td>${escHtml(t.code)}</td><td>${escHtml(t.name)}</td><td>${escHtml(t.ref)}</td><td>${countByCode[t.code] || 0} 次</td></tr>`).join('')}
          </tbody>
        </table>
        <p style="font-size:9.5pt;margin:4px 0 10px">抽查總計 ${insps.length} 次，其中不合格紀錄 ${failInsps} 次；材料檢試驗共登錄 ${mats.length} 筆，均已歸檔編號可溯。</p>

        <h2>四、缺失追蹤閉環彙整（總計 ${defs.length} 件，已結案 ${closedDef} 件，改善率 ${closeRate}%）</h2>
        <table>
          <thead><tr><th style="width:11%">編號</th><th style="width:12%">來源／樁號</th><th>缺失說明與改善對策</th><th style="width:14%">通知／限改</th><th style="width:12%">狀態</th></tr></thead>
          <tbody>
            ${defs.map((d) => `
              <tr>
                <td>${escHtml(d.id)}</td>
                <td>${escHtml(d.source_type)}<br>${escHtml(d.station)}</td>
                <td><strong>缺失：</strong>${escHtml(d.issue_desc)}<br><strong>對策：</strong>${escHtml(d.improve_measure || '待填')}</td>
                <td>通：${escHtml(d.notify_date)}<br>限：${escHtml(d.due_date)}</td>
                <td>${escHtml(d.status)}${d.verify_date ? '<br>' + escHtml(d.verify_date) : ''}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <h2>五、技師督導、機關查核與重要會議紀要</h2>
        <table>
          <thead><tr><th style="width:13%">日期</th><th style="width:13%">類別</th><th>督導／會議重點與指示事項</th><th style="width:10%">狀態</th></tr></thead>
          <tbody>
            ${evts.map((e) => `
              <tr>
                <td>${escHtml(e.event_date)}</td>
                <td>${escHtml(e.event_type)}</td>
                <td>${escHtml(e.summary)}<br><em>指示：${escHtml(e.instructions)}</em></td>
                <td>${escHtml(e.status)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function buildPhotoBookHtml(payload) {
    const m = payload.meta || {};
    const cards = [];

    (payload.daily_logs || []).forEach((d) => {
      (d.photos || []).forEach((ph) => {
        if (ph && ph.url) {
          cards.push({
            tag: `監造日報｜${d.record_date}`,
            title: `${d.station_range || '工區'}`,
            desc: ph.caption || d.work_summary.slice(0, 60),
            url: ph.url
          });
        }
      });
    });

    (payload.defects || []).forEach((d) => {
      if (d.photo_before) {
        cards.push({ tag: `缺失改善前｜${d.id}`, title: `${d.station} ${d.location}`, desc: d.issue_desc, url: d.photo_before });
      }
      if (d.photo_after) {
        cards.push({ tag: `缺失改善後｜${d.id}（${d.status}）`, title: `${d.station} ${d.location}`, desc: d.improve_measure, url: d.photo_after });
      }
    });

    return `
      <div class="a4-doc">
        <h1>工程監造與缺失改善施工照片簿</h1>
        <div class="a4-sub">${escHtml(m.project_name)} ｜ 共收錄 ${cards.length} 張現場實景與改善對照照片</div>
        <div class="a4-photo-grid">
          ${cards.map((c, idx) => `
            <div class="a4-photo-card">
              <img ${imgAttrsForExport(c.url)} alt="施工照片 ${idx + 1}">
              <div class="a4-photo-meta">
                <strong>#${idx + 1} ${escHtml(c.tag)}</strong><br>
                位置：${escHtml(c.title)}<br>
                說明：${escHtml(c.desc)}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function buildDailyLogPrintHtml(payload, log) {
    const m = payload.meta || {};
    const totalWorkers = (log.workers || []).reduce((s, w) => s + (Number(w.count) || 0), 0);
    return `
      <div class="a4-doc">
        <h1>公共工程監造日報表</h1>
        <div class="a4-sub">${escHtml(m.project_name)} ｜ 日報編號：${escHtml(log.id)}</div>
        <table>
          <tr><th style="width:18%">填報日期</th><td style="width:32%">${escHtml(log.record_date)}</td><th style="width:18%">天候</th><td>上午：${escHtml(log.weather_am)} ／ 下午：${escHtml(log.weather_pm)}</td></tr>
          <tr><th>施工樁號區間</th><td>${escHtml(log.station_range)}</td><th>出工人數合計</th><td>${totalWorkers} 人（${(log.workers || []).map((w) => `${escHtml(w.trade)} ${w.count}`).join('、')}）</td></tr>
          <tr><th>主要施工機具</th><td colspan="3">${escHtml(log.machines)}</td></tr>
          <tr><th>當日施工進度與監造要點</th><td colspan="3" style="white-space:pre-line">${escHtml(log.work_summary)}</td></tr>
          <tr><th>工地問題與待協調事項</th><td colspan="3" style="white-space:pre-line">${escHtml(log.issues || '無異常')}</td></tr>
          <tr><th>明日預定作業</th><td colspan="3" style="white-space:pre-line">${escHtml(log.tomorrow_plan || '續行既定工進')}</td></tr>
          <tr><th>建檔／最後維護</th><td>${escHtml(log.created_by)} ／ ${escHtml(log.updated_by)}</td><th>最後更新時間</th><td>${escHtml(log.updated_at)}</td></tr>
        </table>
        ${(log.photos && log.photos.length) ? `
          <h2>當日現場監造照片</h2>
          <div class="a4-photo-grid">
            ${log.photos.map((p) => `
              <div class="a4-photo-card">
                <img ${imgAttrsForExport(p.url)} alt="日報照片">
                <div class="a4-photo-meta">${escHtml(p.caption || '')}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  function buildInspectionPrintHtml(payload, insp) {
    const m = payload.meta || {};
    const resMap = { O: '○ 合格', X: '× 不合格', '/': '／ 不適用' };
    return `
      <div class="a4-doc">
        <h1>施工抽查紀錄表（${escHtml(insp.form_code)}｜${escHtml(insp.form_name)}）</h1>
        <div class="a4-sub">${escHtml(m.project_name)} ｜ 紀錄編號：${escHtml(insp.id)}</div>
        <table>
          <tr><th style="width:18%">抽查日期</th><td style="width:32%">${escHtml(insp.inspect_date)}</td><th style="width:18%">施工階段</th><td>${escHtml(insp.stage)} ${insp.is_hold_point ? '（★ 檢驗停留點）' : ''}</td></tr>
          <tr><th>抽查位置／樁號</th><td colspan="3">${escHtml(insp.station_location)}</td></tr>
          <tr><th>綜合判定</th><td><strong>${escHtml(insp.overall_result)}</strong>（合格 ${insp.pass_count} ／ 不合格 ${insp.fail_count} ／ 不適用 ${insp.na_count}）</td><th>抽查監造角色</th><td>${escHtml(insp.inspector)}</td></tr>
        </table>
        <table>
          <thead><tr><th style="width:7%">項次</th><th style="width:24%">抽查項目</th><th>管理標準</th><th style="width:18%">現場實測／備註</th><th style="width:12%">判定</th></tr></thead>
          <tbody>
            ${(insp.items || []).map((it) => `
              <tr>
                <td>${escHtml(it.no)}</td>
                <td>${it.hold ? '★ ' : ''}${escHtml(it.title)}</td>
                <td>${escHtml(it.std)}</td>
                <td>${escHtml(it.actual || '')}</td>
                <td>${escHtml(resMap[it.result] || it.result)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <table>
          <tr><th style="width:18%">備註與追蹤</th><td>${escHtml(insp.note || '無')}${insp.linked_defect_id ? `（已連動缺失單：${escHtml(insp.linked_defect_id)}）` : ''}</td></tr>
          <tr><th>現場簽核</th><td>${insp.signature ? `<img src="${escHtml(insp.signature)}" style="height:56px;border:1px solid #cbd5e1">` : `（數位紀錄簽核：${escHtml(insp.inspector)}｜${escHtml(insp.updated_at)}）`}</td></tr>
        </table>
      </div>
    `;
  }

  global.ToolboxExport = {
    buildXlsxBytes,
    buildAuditWorkbookSheets,
    exportAuditXlsx,
    exportCsvUtf8Bom,
    buildAuditSummaryHtml,
    buildPhotoBookHtml,
    buildDailyLogPrintHtml,
    buildInspectionPrintHtml
  };
})(window);
