/**
 * QueenCosy L-Shape Sofa Production Planner — Frontend Controller
 * Supports: Multi-PDF Upload, LINE Group Cloud Sync, Pending Approval Queue,
 * Inline Table Editing, Worker/Fabric Summary, and Exact 11-Column Excel (.xlsx) Export.
 */

const STATE = {
  activeTab: 'pending',
  pendingTypeFilter: 'ALL',
  selectedDateFilter: 'ALL', // 'ALL' or 'YYYY-MM-DD' (Bangkok received date)
  showBatchDrawer: false,
  orders: [],
  selectedPendingIds: new Set(),
  workers: [...PlannerEngine.DEFAULT_WORKERS],
  fabricCodes: [...PlannerEngine.DEFAULT_FABRIC_CODES],
  planTitle: PlannerEngine.getDefaultPlanTitle(),
  geminiApiKey: '',
  geminiModel: 'gemini-flash-latest',
  supabase: null
};

// =============================================================================
// 1. UTILITIES & TOAST
// =============================================================================

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icon = type === 'success' ? '✅' : type === 'danger' ? '🚨' : '⚠️';
  el.innerHTML = `<span>${icon}</span><span>${escapeHtml(msg)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

function saveLocalState() {
  try {
    localStorage.setItem('qc_lshape_orders', JSON.stringify(STATE.orders));
    localStorage.setItem('qc_lshape_workers', JSON.stringify(STATE.workers));
    localStorage.setItem('qc_lshape_fabrics', JSON.stringify(STATE.fabricCodes));
    localStorage.setItem('qc_lshape_plan_title', STATE.planTitle);
  } catch (e) {}
}

function loadLocalState() {
  try {
    const rawOrders = localStorage.getItem('qc_lshape_orders');
    if (rawOrders) {
      const parsed = JSON.parse(rawOrders);
      if (Array.isArray(parsed)) STATE.orders = parsed;
    }
    const rawWorkers = localStorage.getItem('qc_lshape_workers');
    if (rawWorkers) {
      const pw = JSON.parse(rawWorkers);
      if (Array.isArray(pw) && pw.length > 0) STATE.workers = pw;
    }
    const rawFabrics = localStorage.getItem('qc_lshape_fabrics');
    if (rawFabrics) {
      const pf = JSON.parse(rawFabrics);
      if (Array.isArray(pf) && pf.length > 0) STATE.fabricCodes = pf;
    }
    const savedTitle = localStorage.getItem('qc_lshape_plan_title');
    if (savedTitle) STATE.planTitle = savedTitle;
  } catch (e) {}
}

// =============================================================================
// 2. CLOUD SYNC (SUPABASE)
// =============================================================================

let isSyncing = false;

async function syncFromCloud(isSilent = true) {
  if (isSyncing) return;
  isSyncing = true;
  const syncIcon = document.getElementById('sync-icon');
  const badge = document.getElementById('cloud-status-badge');
  if (syncIcon) syncIcon.classList.add('spin-icon');

  try {
    const cfg = await PlannerEngine.fetchCloudConfig();
    if (cfg) {
      if (cfg.geminiApiKey) STATE.geminiApiKey = cfg.geminiApiKey;
      if (cfg.geminiModel) STATE.geminiModel = cfg.geminiModel;
      if (Array.isArray(cfg.workers) && cfg.workers.length > 0) STATE.workers = cfg.workers;
      if (Array.isArray(cfg.fabricCodes) && cfg.fabricCodes.length > 0) STATE.fabricCodes = cfg.fabricCodes;
      if (cfg.planTitle) STATE.planTitle = cfg.planTitle;
    }

    const cloudOrders = await PlannerEngine.fetchOrdersFromCloud();
    if (Array.isArray(cloudOrders)) {
      const cloudMap = new Map();
      cloudOrders.forEach(co => { if (co && co.id) cloudMap.set(co.id, co); });

      const mergedMap = new Map();
      const localNewerToPush = [];

      // Merge local & cloud: keep whichever has newer updated_at; push newer local approvals/edits up to Cloud!
      STATE.orders.forEach(loc => {
        if (!loc || !loc.id) return;
        const co = cloudMap.get(loc.id);
        if (!co) {
          mergedMap.set(loc.id, loc);
          localNewerToPush.push(loc);
        } else {
          const locTime = loc.updated_at || '';
          const coTime = co.updated_at || '';
          const locHasUnsyncedApproval = loc.status !== 'PENDING' && co.status === 'PENDING';
          if (locTime > coTime || locHasUnsyncedApproval) {
            mergedMap.set(loc.id, loc);
            localNewerToPush.push(loc);
          } else {
            mergedMap.set(loc.id, co);
          }
        }
      });

      // Add any cloud orders not yet in local
      cloudOrders.forEach(co => {
        if (co && co.id && !mergedMap.has(co.id)) {
          mergedMap.set(co.id, co);
        }
      });

      STATE.orders = Array.from(mergedMap.values()).sort((a, b) => {
        if (a.sort_order !== undefined && b.sort_order !== undefined && a.sort_order !== b.sort_order) {
          return a.sort_order - b.sort_order;
        }
        return (b.created_at || '').localeCompare(a.created_at || '');
      });

      // Auto-push any unsynced local approvals/edits up to Supabase Cloud!
      if (localNewerToPush.length > 0) {
        PlannerEngine.saveOrdersBatchToCloud(localNewerToPush).catch(() => {});
      }
    }

    saveLocalState();
    refreshDatalists();
    renderAll();

    if (badge) {
      const timeStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
      badge.textContent = `🟢 Cloud ออนไลน์ (${timeStr})`;
      badge.className = 'badge badge-success';
    }
    if (!isSilent) {
      showToast(`ดึงข้อมูลล่าสุดจาก LINE / Cloud เรียบร้อย (${STATE.orders.length} รายการ)`, 'success');
    }
  } catch (err) {
    console.warn('Cloud sync warning:', err);
    if (badge) {
      badge.textContent = '🟡 โหมดเครื่องนี้ (Offline)';
      badge.className = 'badge badge-warning';
    }
    if (!isSilent) {
      showToast('ดึงข้อมูลคลาวด์ไม่สำเร็จ: ' + err.message, 'danger');
    }
  } finally {
    isSyncing = false;
    if (syncIcon) syncIcon.classList.remove('spin-icon');
  }
}

function initSupabaseRealtime() {
  if (!window.supabase) return;
  try {
    STATE.supabase = window.supabase.createClient(
      PlannerEngine.DEFAULT_SUPABASE_URL,
      PlannerEngine.DEFAULT_SUPABASE_KEY
    );
    STATE.supabase
      .channel('lshape-planner-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'production_batches' }, (payload) => {
        const src = payload?.new?.source || payload?.old?.source || '';
        if (src === 'QC_LSHAPE_ORDER' || src === 'QC_LSHAPE_CONFIG') {
          syncFromCloud(true);
        }
      })
      .subscribe();
  } catch (e) {
    console.warn('Realtime init warning:', e);
  }
}

// =============================================================================
// 3. MULTI-PDF & IMAGE UPLOAD HANDLER
// =============================================================================

function triggerPdfUpload() {
  const input = document.getElementById('pdf-upload-input');
  if (input) input.click();
}

function handlePdfFilesSelected(event) {
  const files = event.target.files;
  if (files && files.length > 0) {
    processUploadedFiles(Array.from(files));
  }
  event.target.value = '';
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function processUploadedFiles(files) {
  if (!files || files.length === 0) return;

  const progressBar = document.getElementById('scanning-progress-bar');
  const progressText = document.getElementById('scanning-progress-text');
  if (progressBar) progressBar.style.display = 'flex';

  // Ensure Gemini key is loaded
  if (!STATE.geminiApiKey) {
    const cfg = await PlannerEngine.fetchCloudConfig();
    if (cfg && cfg.geminiApiKey) STATE.geminiApiKey = cfg.geminiApiKey;
  }

  let totalAdded = 0;
  let totalSkipped = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (progressText) {
      progressText.textContent = `🤖 AI กำลังอ่านไฟล์ที่ ${i + 1}/${files.length}: ${file.name} ...`;
    }

    try {
      const base64 = await readFileAsBase64(file);
      const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

      let parsedOrders = [];
      // Try direct browser Gemini call first (avoids 4.5MB Vercel serverless payload limit for big batch PDFs)
      if (STATE.geminiApiKey) {
        const res = await PlannerEngine.extractOrdersFromPdfWithGemini(
          base64,
          mimeType,
          STATE.geminiApiKey,
          STATE.geminiModel,
          STATE.fabricCodes
        );
        parsedOrders = res.orders || [];
      } else {
        // Fallback to serverless /api/parse-pdf
        const apiRes = await fetch('/api/parse-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64Data: base64, mimeType, fileName: file.name })
        });
        const apiJson = await apiRes.json();
        if (!apiRes.ok || !apiJson.ok) throw new Error(apiJson.error || 'Parse failed');
        parsedOrders = apiJson.orders || [];
      }

      const existingIds = new Set(
        STATE.orders.map(o => String(o.order_id || '').trim().toLowerCase()).filter(Boolean)
      );

      const newItems = [];
      for (const ord of parsedOrders) {
        const oid = String(ord.order_id || '').trim().toLowerCase();
        if (oid && existingIds.has(oid)) {
          totalSkipped++;
          continue;
        }
        if (oid) existingIds.add(oid);
        ord.source_file = file.name;
        ord.source_channel = mimeType === 'application/pdf' ? 'WEB_PDF' : 'WEB_IMAGE';
        ord.status = 'PENDING';
        newItems.push(ord);
      }

      if (newItems.length > 0) {
        STATE.orders = [...newItems, ...STATE.orders];
        totalAdded += newItems.length;
        saveLocalState();
        PlannerEngine.saveOrdersBatchToCloud(newItems).catch(() => {});
      }
    } catch (err) {
      console.error('File parse error:', err);
      showToast(`อ่านไฟล์ ${file.name} ไม่สำเร็จ: ${err.message}`, 'danger');
    }
  }

  if (progressBar) progressBar.style.display = 'none';
  switchTab('pending');
  renderAll();

  if (totalAdded > 0) {
    showToast(`📄 อ่าน PDF สำเร็จ! เพิ่มเข้าคิวรออนุมัติ ${totalAdded} ออเดอร์${totalSkipped > 0 ? ` (ข้ามซ้ำ ${totalSkipped})` : ''}`, 'success');
  } else if (totalSkipped > 0) {
    showToast(`รายการในไฟล์ทั้งหมดมีอยู่ในระบบแล้ว (${totalSkipped} รายการ)`, 'warning');
  }
}

// =============================================================================
// 4. TABS, FILTERS & RENDERING
// =============================================================================

function switchTab(tabName) {
  STATE.activeTab = tabName;
  ['pending', 'approved', 'rejected'].forEach(t => {
    const btn = document.getElementById(`tab-btn-${t}`);
    const panel = document.getElementById(`panel-${t}`);
    if (btn) btn.classList.toggle('active', t === tabName);
    if (panel) panel.classList.toggle('active', t === tabName);
  });
  renderAll();
}

function setPendingTypeFilter(val) {
  STATE.pendingTypeFilter = val;
  document.querySelectorAll('.filter-chip').forEach(el => {
    el.classList.toggle('active', el.dataset.filter === val);
  });
  renderPendingTable();
}

function refreshDatalists() {
  const fabList = document.getElementById('fabric-codes-datalist');
  if (fabList) {
    fabList.innerHTML = STATE.fabricCodes
      .map(f => `<option value="${escapeHtml(f.code)}">`)
      .join('');
  }
  const workList = document.getElementById('workers-datalist');
  if (workList) {
    workList.innerHTML = STATE.workers
      .map(w => `<option value="${escapeHtml(w)}">`)
      .join('');
  }
}

function getOrderReceivedInfo(ord) {
  if (!ord) return { dateIso: '', dateThai: '-', timeThai: '' };
  if (ord.received_date_iso && ord.received_date_display) {
    return {
      dateIso: ord.received_date_iso,
      dateThai: ord.received_date_display,
      timeThai: ord.received_time_display || PlannerEngine.getBangkokDateParts(ord.created_at).timeThai
    };
  }
  return PlannerEngine.getBangkokDateParts(ord.created_at);
}

function getDateFilteredOrders() {
  if (!STATE.selectedDateFilter || STATE.selectedDateFilter === 'ALL') {
    return STATE.orders;
  }
  return STATE.orders.filter(o => getOrderReceivedInfo(o).dateIso === STATE.selectedDateFilter);
}

function setDateFilter(dateIso) {
  STATE.selectedDateFilter = dateIso || 'ALL';
  STATE.selectedPendingIds.clear();
  const selectAllEl = document.getElementById('pending-select-all');
  if (selectAllEl) selectAllEl.checked = false;
  renderAll();
}

function toggleDailyBatchDrawer() {
  STATE.showBatchDrawer = !STATE.showBatchDrawer;
  const drawer = document.getElementById('daily-batch-drawer');
  if (drawer) {
    drawer.style.display = STATE.showBatchDrawer ? 'grid' : 'none';
  }
}

function onDailyDropdownChange(val) {
  setDateFilter(val || 'ALL');
}

function onDailyCalendarChange(val) {
  if (!val) {
    setDateFilter('ALL');
  } else {
    setDateFilter(val);
  }
}

function selectQuickDate(mode) {
  const now = new Date();
  if (mode === 'TODAY') {
    const todayIso = PlannerEngine.getBangkokDateParts(now.toISOString()).dateIso;
    setDateFilter(todayIso);
  } else if (mode === 'YESTERDAY') {
    const yest = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yestIso = PlannerEngine.getBangkokDateParts(yest.toISOString()).dateIso;
    setDateFilter(yestIso);
  } else {
    setDateFilter('ALL');
  }
}

function renderDailyMonitor() {
  const selectEl = document.getElementById('daily-date-select');
  const pickerEl = document.getElementById('daily-date-picker');
  const drawerEl = document.getElementById('daily-batch-drawer');
  const summaryEl = document.getElementById('daily-monitor-summary-badge');
  const batchCountEl = document.getElementById('daily-batch-count');
  if (!selectEl) return;

  // Group ALL orders by Bangkok received date
  const dayMap = new Map();
  STATE.orders.forEach(o => {
    const info = getOrderReceivedInfo(o);
    const key = info.dateIso || 'UNKNOWN';
    if (!dayMap.has(key)) {
      dayMap.set(key, {
        dateIso: key,
        dateThai: info.dateThai || 'ไม่ระบุวัน',
        total: 0,
        lshape: 0,
        other: 0,
        latestTime: '',
        latestCreated: '',
        batches: new Map()
      });
    }
    const bucket = dayMap.get(key);
    bucket.total += 1;
    if (o.is_lshape) bucket.lshape += 1;
    else bucket.other += 1;

    const cAt = o.created_at || '';
    if (cAt > bucket.latestCreated) {
      bucket.latestCreated = cAt;
      bucket.latestTime = info.timeThai;
    }

    const batchKey = `${info.timeThai || '-'}__${o.source_file || 'ไม่ระบุไฟล์'}`;
    if (!bucket.batches.has(batchKey)) {
      bucket.batches.set(batchKey, {
        dateThai: info.dateThai,
        timeThai: info.timeThai,
        fileName: o.source_file || 'ไม่ระบุไฟล์',
        channel: o.source_channel || 'LINE_PDF',
        total: 0,
        lshape: 0,
        other: 0,
        latestCreated: cAt
      });
    }
    const bItem = bucket.batches.get(batchKey);
    bItem.total += 1;
    if (o.is_lshape) bItem.lshape += 1;
    else bItem.other += 1;
  });

  const sortedDays = Array.from(dayMap.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  const now = new Date();
  const todayIso = PlannerEngine.getBangkokDateParts(now.toISOString()).dateIso;
  const yesterdayIso = PlannerEngine.getBangkokDateParts(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()).dateIso;

  // Populate scalable Dropdown
  const allTotal = STATE.orders.length;
  const allL = STATE.orders.filter(o => o.is_lshape).length;
  const optionsHtml = [
    `<option value="ALL">📊 ทุกวันทั้งหมด (${allTotal} ออเดอร์ • ${sortedDays.length} วัน)</option>`
  ];

  sortedDays.forEach(d => {
    const prefix = d.dateIso === todayIso ? '🟢 วันนี้ ' : (d.dateIso === yesterdayIso ? '📆 เมื่อวาน ' : '📅 ');
    optionsHtml.push(
      `<option value="${escapeHtml(d.dateIso)}">${prefix}${escapeHtml(d.dateThai)} — ${d.total} ออเดอร์ (ตัวแอล ${d.lshape} | รุ่นอื่น ${d.other})</option>`
    );
  });

  // If user picked a calendar date with 0 orders, include it as an option so dropdown stays in sync
  if (STATE.selectedDateFilter !== 'ALL' && !dayMap.has(STATE.selectedDateFilter)) {
    const customThai = PlannerEngine.parseAndFormatThaiShortDate(STATE.selectedDateFilter).shortThai || STATE.selectedDateFilter;
    optionsHtml.push(
      `<option value="${escapeHtml(STATE.selectedDateFilter)}">📅 ${escapeHtml(customThai)} — 0 ออเดอร์ (ไม่มีข้อมูล)</option>`
    );
  }

  selectEl.innerHTML = optionsHtml.join('');
  selectEl.value = STATE.selectedDateFilter;

  // Sync Calendar Date Picker
  if (pickerEl) {
    pickerEl.value = STATE.selectedDateFilter === 'ALL' ? '' : STATE.selectedDateFilter;
  }

  // Highlight active quick button
  const btnToday = document.getElementById('btn-date-today');
  const btnYest = document.getElementById('btn-date-yesterday');
  const btnAll = document.getElementById('btn-date-all');
  if (btnToday) btnToday.classList.toggle('active-quick', STATE.selectedDateFilter === todayIso);
  if (btnYest) btnYest.classList.toggle('active-quick', STATE.selectedDateFilter === yesterdayIso);
  if (btnAll) btnAll.classList.toggle('active-quick', STATE.selectedDateFilter === 'ALL');

  // Collect PDF batches for currently selected date filter
  let activeBatches = [];
  if (STATE.selectedDateFilter === 'ALL') {
    sortedDays.forEach(d => {
      activeBatches.push(...Array.from(d.batches.values()));
    });
  } else {
    const foundDay = dayMap.get(STATE.selectedDateFilter);
    if (foundDay) activeBatches = Array.from(foundDay.batches.values());
  }
  activeBatches.sort((a, b) => (b.latestCreated || '').localeCompare(a.latestCreated || ''));

  if (batchCountEl) batchCountEl.textContent = String(activeBatches.length);

  if (summaryEl) {
    if (STATE.selectedDateFilter === 'ALL') {
      const latestDay = sortedDays[0];
      summaryEl.textContent = `รวม ${allTotal} ออเดอร์ (ตัวแอล ${allL} • รุ่นอื่น ${allTotal - allL})${latestDay ? ` • อ่านล่าสุด ${latestDay.dateThai} ${latestDay.latestTime}` : ''}`;
    } else {
      const fd = dayMap.get(STATE.selectedDateFilter);
      if (fd) {
        summaryEl.textContent = `${fd.dateThai}: ${fd.total} ออเดอร์ (ตัวแอล ${fd.lshape} • รุ่นอื่น ${fd.other}) • อ่านล่าสุด ${fd.latestTime}`;
      } else {
        const customThai = PlannerEngine.parseAndFormatThaiShortDate(STATE.selectedDateFilter).shortThai || STATE.selectedDateFilter;
        summaryEl.textContent = `${customThai}: ไม่พบออเดอร์ที่บอทอ่านในวันนี้`;
      }
    }
  }

  if (drawerEl) {
    drawerEl.style.display = STATE.showBatchDrawer ? 'grid' : 'none';
    if (activeBatches.length === 0) {
      drawerEl.innerHTML = `<div style="font-size: 12px; color: var(--text-muted); padding: 6px;">ยังไม่มีประวัติรอบไฟล์ที่อ่านในวันที่เลือก</div>`;
    } else {
      drawerEl.innerHTML = activeBatches.map(b => {
        const chTag = String(b.channel || '').includes('LINE') ? '💬 LINE' : '💻 เว็บ';
        return `
          <div class="batch-log-item">
            <div class="batch-log-top">
              <span>🕒 ${escapeHtml(b.dateThai)} ${escapeHtml(b.timeThai)}</span>
              <span class="badge badge-indigo">${b.total} ออเดอร์</span>
            </div>
            <div class="batch-log-sub">📄 ${escapeHtml(b.fileName)} (${chTag})</div>
            <div class="batch-log-sub">🛋️ ตัวแอล ${b.lshape} &bull; 📦 รุ่นอื่น ${b.other}</div>
          </div>
        `;
      }).join('');
    }
  }
}

function renderAll() {
  renderDailyMonitor();
  updateKPIsAndBadges();
  renderPendingTable();
  renderApprovedTable();
  renderRejectedTable();
}

function updateKPIsAndBadges() {
  const scopedOrders = getDateFilteredOrders();
  const pending = scopedOrders.filter(o => o.status === 'PENDING');
  const pendingL = pending.filter(o => o.is_lshape);
  const pendingOther = pending.length - pendingL.length;

  const approved = scopedOrders.filter(o => o.status === 'APPROVED');
  const rejected = scopedOrders.filter(o => o.status === 'REJECTED');

  const leftCount = approved.filter(o => String(o.corner || '').includes('ซ้าย')).length;
  const rightCount = approved.filter(o => String(o.corner || '').includes('ขวา')).length;
  const otherCornerCount = approved.length - leftCount - rightCount;

  // Fabric breakdown for approved
  const fabricCounts = {};
  approved.forEach(o => {
    const f = (o.fabric_code || 'ไม่ระบุผ้า').trim();
    fabricCounts[f] = (fabricCounts[f] || 0) + (Number(o.qty) || 1);
  });
  const fabricEntries = Object.entries(fabricCounts).sort((a, b) => b[1] - a[1]);

  document.getElementById('kpi-pending-total').textContent = `${pending.length} รายการ`;
  document.getElementById('kpi-pending-breakdown').textContent = `ตัวแอล ${pendingL.length} • รุ่นอื่นปนมา ${pendingOther}`;
  document.getElementById('kpi-approved-total').textContent = `${approved.length} ตัว`;
  document.getElementById('kpi-approved-sub').textContent = approved.length > 0 ? 'พร้อมดาวน์โหลด Excel (.xlsx)' : 'ยังไม่ได้กดอนุมัติรายการ';
  document.getElementById('kpi-corner-split').textContent = `ซ้าย ${leftCount} / ขวา ${rightCount}`;
  document.getElementById('kpi-corner-other').textContent = `รุ่นอื่น/รอระบุมุม ${otherCornerCount}`;
  document.getElementById('kpi-fabric-types').textContent = `${fabricEntries.length} สี/ผ้า`;
  document.getElementById('kpi-top-fabric').textContent = fabricEntries[0]
    ? `มากสุด: ${fabricEntries[0][0]} (${fabricEntries[0][1]} ตัว)`
    : 'ยังไม่มีรายการอนุมัติ';

  document.getElementById('tab-pill-pending').textContent = String(pending.length);
  document.getElementById('tab-pill-approved').textContent = String(approved.length);
  document.getElementById('tab-pill-rejected').textContent = String(rejected.length);
  document.getElementById('selected-pending-count').textContent = String(STATE.selectedPendingIds.size);

  // Plan Title sync
  const titleInput = document.getElementById('plan-title-input');
  if (titleInput && titleInput.value !== STATE.planTitle) {
    titleInput.value = STATE.planTitle;
  }
  const tableTitleCell = document.getElementById('table-plan-title-cell');
  if (tableTitleCell) tableTitleCell.textContent = STATE.planTitle;
  const printTitle = document.getElementById('print-sheet-title');
  if (printTitle) printTitle.textContent = STATE.planTitle;
}

function buildWorkerOptionsHtml(selectedWorker) {
  const opts = [`<option value="">-- เลือกช่าง --</option>`];
  const list = Array.from(new Set([...STATE.workers, selectedWorker].filter(Boolean)));
  list.forEach(w => {
    const sel = w === selectedWorker ? 'selected' : '';
    opts.push(`<option value="${escapeHtml(w)}" ${sel}>${escapeHtml(w)}</option>`);
  });
  return opts.join('');
}

function renderPendingTable() {
  const tbody = document.getElementById('pending-tbody');
  if (!tbody) return;

  const search = (document.getElementById('pending-search-input')?.value || '').trim().toLowerCase();
  let list = getDateFilteredOrders().filter(o => o.status === 'PENDING');

  if (STATE.pendingTypeFilter === 'LSHAPE') {
    list = list.filter(o => o.is_lshape);
  } else if (STATE.pendingTypeFilter === 'OTHER') {
    list = list.filter(o => !o.is_lshape);
  }

  if (search) {
    list = list.filter(o =>
      `${o.customer_display} ${o.order_id} ${o.fabric_code} ${o.corner} ${o.product_name} ${o.platform} ${o.carrier}`.toLowerCase().includes(search)
    );
  }

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="14" class="empty-row">
          <div style="font-size: 32px; margin-bottom: 6px;">📭</div>
          <div style="font-weight: 700; font-size: 15px; color: var(--text);">ยังไม่มีรายการรออนุมัติในหมวด/วันที่เลือก</div>
          <div style="font-size: 12.5px; margin-top: 4px;">ส่งไฟล์ PDF ใบปะหน้าพัสดุในกลุ่ม LINE <strong>"ส่งลาเบลประจำวัน"</strong> หรือกดปุ่ม <strong>"อัปโหลดไฟล์ PDF"</strong> ด้านบนได้เลยครับ</div>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = list.map(o => {
    const checked = STATE.selectedPendingIds.has(o.id) ? 'checked' : '';
    const typeBadge = o.is_lshape
      ? `<span class="badge badge-indigo">🛋️ ตัวแอล</span>`
      : `<span class="badge badge-warning" title="${escapeHtml(o.product_name)}">📦 รุ่นอื่น</span>`;
    const rowClass = o.is_lshape ? '' : 'row-other-model';
    const safeId = escapeHtml(o.id);
    const rec = getOrderReceivedInfo(o);
    const srcIcon = String(o.source_channel || '').includes('LINE') ? '💬' : '💻';

    return `
      <tr class="${rowClass}">
        <td style="text-align: center;">
          <input type="checkbox" ${checked} onchange="toggleSelectPendingRow('${safeId}', this.checked)">
        </td>
        <td>
          <span class="date-cell-badge">${escapeHtml(rec.dateThai)}</span>
          <div class="date-cell-time">${srcIcon} ${escapeHtml(rec.timeThai)}</div>
        </td>
        <td>
          ${typeBadge}
          <div style="font-size: 10.5px; color: var(--text-muted); margin-top: 2px; max-width: 102px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(o.product_name || o.source_file)}">
            ${escapeHtml(o.source_file || o.product_name || '')}
          </div>
        </td>
        <td>
          <select class="cell-select" onchange="updateOrderField('${safeId}', 'worker', this.value)">
            ${buildWorkerOptionsHtml(o.worker)}
          </select>
        </td>
        <td>
          <input type="text" class="cell-input bold" value="${escapeHtml(o.customer_display)}" onchange="updateOrderField('${safeId}', 'customer_display', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input mono" value="${escapeHtml(o.order_id)}" onchange="updateOrderField('${safeId}', 'order_id', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" list="fabric-codes-datalist" value="${escapeHtml(o.fabric_code)}" onchange="updateOrderField('${safeId}', 'fabric_code', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.corner)}" onchange="updateOrderCorner('${safeId}', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.platform)}" onchange="updateOrderField('${safeId}', 'platform', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.carrier)}" onchange="updateOrderField('${safeId}', 'carrier', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.order_date_display)}" placeholder="-" onchange="updateOrderField('${safeId}', 'order_date_display', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input bold" value="${escapeHtml(o.ship_by_display)}" placeholder="เช่น 21 ธค.69" onchange="updateOrderField('${safeId}', 'ship_by_display', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.seller)}" placeholder="-" onchange="updateOrderField('${safeId}', 'seller', this.value)">
        </td>
        <td style="text-align: right; white-space: nowrap;">
          <button type="button" class="btn btn-success btn-xs" onclick="setOrderStatus('${safeId}', 'APPROVED')" title="อนุมัติเข้าแผนผลิต">✅ อนุมัติ</button>
          <button type="button" class="btn btn-outline btn-xs" style="color: #b91c1c;" onclick="setOrderStatus('${safeId}', 'REJECTED')" title="คัดออก (ไม่ใช่ตัวแอล)">🚫</button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderApprovedTable() {
  const tbody = document.getElementById('approved-tbody');
  const workerBox = document.getElementById('approved-worker-summary');
  const fabricBox = document.getElementById('approved-fabric-summary');
  if (!tbody) return;

  const list = getDateFilteredOrders().filter(o => o.status === 'APPROVED');

  // Summaries
  if (workerBox) {
    const wCounts = {};
    list.forEach(o => {
      const w = o.worker || 'ยังไม่ระบุช่าง';
      wCounts[w] = (wCounts[w] || 0) + 1;
    });
    const entries = Object.entries(wCounts);
    workerBox.innerHTML = entries.length > 0
      ? entries.map(([w, c]) => `<span class="stat-chip">${escapeHtml(w)}: ${c} ตัว</span>`).join('')
      : `<span style="font-size: 12px; color: var(--text-muted);">ยังไม่มีรายการอนุมัติ</span>`;
  }

  if (fabricBox) {
    const fCounts = {};
    list.forEach(o => {
      const f = o.fabric_code || 'ไม่ระบุผ้า';
      fCounts[f] = (fCounts[f] || 0) + 1;
    });
    const entries = Object.entries(fCounts).sort((a, b) => b[1] - a[1]);
    fabricBox.innerHTML = entries.length > 0
      ? entries.map(([f, c]) => `<span class="stat-chip fabric">${escapeHtml(f)}: ${c} ตัว</span>`).join('')
      : `<span style="font-size: 12px; color: var(--text-muted);">ยังไม่มีรายการอนุมัติ</span>`;
  }

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="13" class="empty-row">
          <div style="font-size: 32px; margin-bottom: 6px;">📋</div>
          <div style="font-weight: 700; font-size: 15px; color: var(--text);">ยังไม่มีรายการที่อนุมัติในแผนผลิต</div>
          <div style="font-size: 12.5px; margin-top: 4px;">ไปที่แท็บ <strong>"1. คิวรอตรวจสอบ &amp; อนุมัติ"</strong> แล้วกดอนุมัติรายการโซฟาตัวแอลที่ต้องการผลิตครับ</div>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = list.map((o, idx) => {
    const safeId = escapeHtml(o.id);
    const rec = getOrderReceivedInfo(o);
    return `
      <tr>
        <td>
          <select class="cell-select" style="font-weight: 700;" onchange="updateOrderField('${safeId}', 'worker', this.value)">
            ${buildWorkerOptionsHtml(o.worker)}
          </select>
        </td>
        <td style="text-align: center; font-weight: 700;">${idx + 1}</td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.customer_display)}" onchange="updateOrderField('${safeId}', 'customer_display', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input mono" value="${escapeHtml(o.order_id)}" onchange="updateOrderField('${safeId}', 'order_id', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" list="fabric-codes-datalist" value="${escapeHtml(o.fabric_code)}" onchange="updateOrderField('${safeId}', 'fabric_code', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.corner)}" onchange="updateOrderCorner('${safeId}', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.platform)}" onchange="updateOrderField('${safeId}', 'platform', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.carrier)}" onchange="updateOrderField('${safeId}', 'carrier', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.order_date_display)}" onchange="updateOrderField('${safeId}', 'order_date_display', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input bold" value="${escapeHtml(o.ship_by_display)}" onchange="updateOrderField('${safeId}', 'ship_by_display', this.value)">
        </td>
        <td>
          <input type="text" class="cell-input" value="${escapeHtml(o.seller)}" onchange="updateOrderField('${safeId}', 'seller', this.value)">
        </td>
        <td class="no-print">
          <span class="date-cell-badge">${escapeHtml(rec.dateThai)}</span>
          <div class="date-cell-time">${escapeHtml(rec.timeThai)}</div>
        </td>
        <td class="no-print" style="text-align: right; white-space: nowrap;">
          <button type="button" class="btn btn-outline btn-xs" onclick="moveApprovedRow('${safeId}', -1)" title="เลื่อนขึ้น">↑</button>
          <button type="button" class="btn btn-outline btn-xs" onclick="moveApprovedRow('${safeId}', 1)" title="เลื่อนลง">↓</button>
          <button type="button" class="btn btn-outline btn-xs" onclick="setOrderStatus('${safeId}', 'PENDING')" title="ส่งกลับคิวรอตรวจ">↩️</button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderRejectedTable() {
  const tbody = document.getElementById('rejected-tbody');
  if (!tbody) return;
  const list = getDateFilteredOrders().filter(o => o.status === 'REJECTED');

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-row">ไม่มีรายการที่ถูกคัดออกในวันที่เลือก</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(o => {
    const safeId = escapeHtml(o.id);
    const rec = getOrderReceivedInfo(o);
    return `
      <tr>
        <td>
          <span class="date-cell-badge">${escapeHtml(rec.dateThai)}</span>
          <div class="date-cell-time">${escapeHtml(rec.timeThai)}</div>
        </td>
        <td>
          <span class="badge badge-neutral">${escapeHtml(o.corner)}</span>
          <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${escapeHtml(o.product_name || '-')}</div>
        </td>
        <td><strong>${escapeHtml(o.customer_display)}</strong></td>
        <td style="font-family: monospace;">${escapeHtml(o.order_id)}</td>
        <td>${escapeHtml(o.fabric_code)}</td>
        <td>${escapeHtml(o.platform)} / ${escapeHtml(o.carrier)}</td>
        <td>${escapeHtml(o.ship_by_display || '-')}</td>
        <td style="text-align: right; white-space: nowrap;">
          <button type="button" class="btn btn-outline btn-xs" onclick="setOrderStatus('${safeId}', 'PENDING')">↩️ คืนเข้าคิว</button>
          <button type="button" class="btn btn-outline btn-xs" style="color: #b91c1c;" onclick="permanentlyDeleteOrder('${safeId}')">🗑️ ลบถาวร</button>
        </td>
      </tr>
    `;
  }).join('');
}

// =============================================================================
// 5. ROW EDITING, SELECTION & APPROVAL ACTIONS
// =============================================================================

function updateOrderField(orderId, field, value) {
  const ord = STATE.orders.find(o => o.id === orderId);
  if (!ord) return;
  ord[field] = String(value || '').trim();
  ord.updated_at = new Date().toISOString();
  saveLocalState();
  PlannerEngine.saveOrderToCloud(ord).catch(() => {});
  updateKPIsAndBadges();
  if (STATE.activeTab === 'approved' && (field === 'worker' || field === 'fabric_code')) {
    renderApprovedTable();
  }
}

function updateOrderCorner(orderId, value) {
  const ord = STATE.orders.find(o => o.id === orderId);
  if (!ord) return;
  const v = String(value || '').trim();
  ord.corner = v;
  ord.is_lshape = v.includes('แอล') || v.toLowerCase().includes('l-shape');
  ord.updated_at = new Date().toISOString();
  saveLocalState();
  PlannerEngine.saveOrderToCloud(ord).catch(() => {});
  renderAll();
}

function setOrderStatus(orderId, newStatus) {
  const ord = STATE.orders.find(o => o.id === orderId);
  if (!ord) return;
  ord.status = newStatus;
  ord.updated_at = new Date().toISOString();
  STATE.selectedPendingIds.delete(orderId);
  saveLocalState();
  PlannerEngine.saveOrderToCloud(ord).catch(() => {});
  renderAll();

  if (newStatus === 'APPROVED') {
    showToast(`✅ อนุมัติ "${ord.customer_display}" เข้าตารางแผนผลิตแล้ว`, 'success');
  } else if (newStatus === 'REJECTED') {
    showToast(`คัดรายการ "${ord.customer_display}" ออกแล้ว`, 'warning');
  } else {
    showToast(`ส่งคืน "${ord.customer_display}" กลับคิวรอตรวจสอบแล้ว`, 'success');
  }
}

function toggleSelectPendingRow(orderId, checked) {
  if (checked) STATE.selectedPendingIds.add(orderId);
  else STATE.selectedPendingIds.delete(orderId);
  document.getElementById('selected-pending-count').textContent = String(STATE.selectedPendingIds.size);
}

function toggleSelectAllPending(checked) {
  const search = (document.getElementById('pending-search-input')?.value || '').trim().toLowerCase();
  let list = getDateFilteredOrders().filter(o => o.status === 'PENDING');
  if (STATE.pendingTypeFilter === 'LSHAPE') list = list.filter(o => o.is_lshape);
  if (STATE.pendingTypeFilter === 'OTHER') list = list.filter(o => !o.is_lshape);
  if (search) {
    list = list.filter(o => `${o.customer_display} ${o.order_id} ${o.fabric_code} ${o.corner}`.toLowerCase().includes(search));
  }
  list.forEach(o => {
    if (checked) STATE.selectedPendingIds.add(o.id);
    else STATE.selectedPendingIds.delete(o.id);
  });
  renderPendingTable();
  updateKPIsAndBadges();
}

function approveSelectedPending() {
  if (STATE.selectedPendingIds.size === 0) {
    showToast('กรุณาติ๊กเลือกรายการที่ต้องการอนุมัติก่อนครับ', 'warning');
    return;
  }
  const changed = [];
  STATE.orders.forEach(o => {
    if (o.status === 'PENDING' && STATE.selectedPendingIds.has(o.id)) {
      o.status = 'APPROVED';
      o.updated_at = new Date().toISOString();
      changed.push(o);
    }
  });
  STATE.selectedPendingIds.clear();
  const selectAllEl = document.getElementById('pending-select-all');
  if (selectAllEl) selectAllEl.checked = false;

  saveLocalState();
  PlannerEngine.saveOrdersBatchToCloud(changed).catch(() => {});
  renderAll();
  showToast(`✅ อนุมัติเข้าแผนผลิตสำเร็จ ${changed.length} รายการ!`, 'success');
}

function approveAllLShapePending() {
  const lshapePending = getDateFilteredOrders().filter(o => o.status === 'PENDING' && o.is_lshape);
  if (lshapePending.length === 0) {
    showToast('ไม่มีรายการโซฟาตัวแอลที่รออนุมัติในวันที่เลือกครับ', 'warning');
    return;
  }
  if (!confirm(`ยืนยันอนุมัติ "โซฟาตัวแอล" ทั้งหมด ${lshapePending.length} รายการ เข้าสู่ตารางแผนผลิต?`)) return;

  lshapePending.forEach(o => {
    o.status = 'APPROVED';
    o.updated_at = new Date().toISOString();
    STATE.selectedPendingIds.delete(o.id);
  });
  saveLocalState();
  PlannerEngine.saveOrdersBatchToCloud(lshapePending).catch(() => {});
  switchTab('approved');
  showToast(`🛋️ อนุมัติโซฟาตัวแอลเข้าแผนผลิต ${lshapePending.length} ตัวเรียบร้อย!`, 'success');
}

function rejectNonLShapePending() {
  const others = getDateFilteredOrders().filter(o => o.status === 'PENDING' && !o.is_lshape);
  if (others.length === 0) {
    showToast('ไม่มีรายการรุ่นอื่นปนอยู่ในวันที่เลือกครับ', 'warning');
    return;
  }
  if (!confirm(`ต้องการคัดรายการ "รุ่นอื่นที่ไม่ใช่ตัวแอล" ออกทั้งหมด ${others.length} รายการใช่หรือไม่?`)) return;

  others.forEach(o => {
    o.status = 'REJECTED';
    o.updated_at = new Date().toISOString();
    STATE.selectedPendingIds.delete(o.id);
  });
  saveLocalState();
  PlannerEngine.saveOrdersBatchToCloud(others).catch(() => {});
  renderAll();
  showToast(`🚫 คัดรุ่นอื่นออกแล้ว ${others.length} รายการ`, 'success');
}

function permanentlyDeleteOrder(orderId) {
  STATE.orders = STATE.orders.filter(o => o.id !== orderId);
  saveLocalState();
  PlannerEngine.deleteOrderFromCloud(orderId).catch(() => {});
  renderAll();
  showToast('ลบรายการออกจากระบบแล้ว', 'success');
}

function purgeAllRejected() {
  const rejected = STATE.orders.filter(o => o.status === 'REJECTED');
  if (rejected.length === 0) return;
  if (!confirm(`ต้องการลบรายการที่คัดออกทั้งหมด ${rejected.length} รายการถาวรใช่หรือไม่?`)) return;

  STATE.orders = STATE.orders.filter(o => o.status !== 'REJECTED');
  saveLocalState();
  rejected.forEach(o => PlannerEngine.deleteOrderFromCloud(o.id).catch(() => {}));
  renderAll();
  showToast(`ลบรายการที่คัดออกแล้ว ${rejected.length} รายการ`, 'success');
}

function clearApprovedBatch() {
  const approved = STATE.orders.filter(o => o.status === 'APPROVED');
  if (approved.length === 0) {
    showToast('ไม่มีรายการในแผนผลิตให้ล้างครับ', 'warning');
    return;
  }
  if (!confirm(`ยืนยันล้างรายการในแผนผลิตที่อนุมัติแล้วทั้งหมด ${approved.length} ตัว เพื่อเริ่มวางแผนรอบวันใหม่? (แนะนำให้ดาวน์โหลด Excel เก็บไว้ก่อน)`)) {
    return;
  }
  STATE.orders = STATE.orders.filter(o => o.status !== 'APPROVED');
  saveLocalState();
  approved.forEach(o => PlannerEngine.deleteOrderFromCloud(o.id).catch(() => {}));
  renderAll();
  showToast('🧹 ล้างแผนผลิตรอบเก่าเรียบร้อย พร้อมรับแผนวันใหม่แล้ว!', 'success');
}

function sortApprovedBy(criteria) {
  const approved = STATE.orders.filter(o => o.status === 'APPROVED');
  const others = STATE.orders.filter(o => o.status !== 'APPROVED');

  approved.sort((a, b) => {
    if (criteria === 'worker') {
      const idxA = STATE.workers.indexOf(a.worker);
      const idxB = STATE.workers.indexOf(b.worker);
      const wA = idxA === -1 ? 999 : idxA;
      const wB = idxB === -1 ? 999 : idxB;
      if (wA !== wB) return wA - wB;
      return (a.worker || 'zzz').localeCompare(b.worker || 'zzz', 'th');
    }
    if (criteria === 'ship_date') {
      return (a.ship_by_iso || '9999').localeCompare(b.ship_by_iso || '9999');
    }
    if (criteria === 'fabric') {
      return (a.fabric_code || '').localeCompare(b.fabric_code || '', 'th');
    }
    if (criteria === 'corner') {
      return (a.corner || '').localeCompare(b.corner || '', 'th');
    }
    return 0;
  });

  approved.forEach((o, i) => { o.sort_order = i; });
  STATE.orders = [...approved, ...others];
  saveLocalState();
  renderApprovedTable();
  showToast('จัดเรียงตารางแผนผลิตเรียบร้อยแล้ว', 'success');
}

function moveApprovedRow(orderId, delta) {
  const approved = STATE.orders.filter(o => o.status === 'APPROVED');
  const others = STATE.orders.filter(o => o.status !== 'APPROVED');
  const idx = approved.findIndex(o => o.id === orderId);
  const targetIdx = idx + delta;
  if (idx === -1 || targetIdx < 0 || targetIdx >= approved.length) return;

  const [moved] = approved.splice(idx, 1);
  approved.splice(targetIdx, 0, moved);
  approved.forEach((o, i) => { o.sort_order = i; });

  STATE.orders = [...approved, ...others];
  saveLocalState();
  renderApprovedTable();
}

function onPlanTitleChange(val) {
  STATE.planTitle = String(val || '').trim() || PlannerEngine.getDefaultPlanTitle();
  saveLocalState();
  PlannerEngine.saveCloudConfig({ planTitle: STATE.planTitle }).catch(() => {});
  updateKPIsAndBadges();
}

// =============================================================================
// 6. EXCEL (.XLSX) EXPORT — EXACT 11-COLUMN PRODUCTION SHEET (MATCHES IMAGE 2)
// =============================================================================

function exportApprovedToExcel() {
  if (typeof XLSX === 'undefined') {
    alert('ไม่พบไลบรารี SheetJS (XLSX) กรุณารีเฟรชหน้าเว็บ');
    return;
  }

  const approved = getDateFilteredOrders().filter(o => o.status === 'APPROVED');
  if (approved.length === 0) {
    showToast('ยังไม่มีรายการที่อนุมัติสำหรับส่งออก Excel ครับ', 'warning');
    return;
  }

  const titleText = STATE.planTitle || PlannerEngine.getDefaultPlanTitle();

  // Build exact 2D Array matching Image 2 layout!
  const sheetData = [
    ['', '', titleText, '', '', '', '', '', '', '', ''],
    ['งานผลิต', 'ลำดับ', 'ชื่อ - นามสกุล', 'เลขที่คำสั่งซื้อ', 'รหัสผ้า', 'เข้ามุม', 'ช่องทางขาย', 'ส่งขนส่ง', 'สั่งวันที่', 'ส่งไม่เกิน', 'เซลล์']
  ];

  approved.forEach((o, idx) => {
    sheetData.push([
      o.worker || '',
      idx + 1,
      o.customer_display || '',
      String(o.order_id || ''), // Keep as strict string so 18-digit TikTok ID never becomes 5.87E+17!
      o.fabric_code || '',
      o.corner || '',
      o.platform || '',
      o.carrier || '',
      o.order_date_display || '',
      o.ship_by_display || '',
      o.seller || ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // Merge Title Banner across C1:F1 just like Image 2
  ws['!merges'] = [{ s: { r: 0, c: 2 }, e: { r: 0, c: 5 } }];

  // Force Order ID column (Column D, index 3) to text format '@'
  for (let r = 2; r < sheetData.length; r++) {
    const cellAddr = XLSX.utils.encode_cell({ r, c: 3 });
    if (ws[cellAddr]) {
      ws[cellAddr].t = 's';
      ws[cellAddr].z = '@';
    }
  }

  // Optimal Column Widths for Printing A4 Landscape
  ws['!cols'] = [
    { wch: 11 }, // งานผลิต
    { wch: 7 },  // ลำดับ
    { wch: 34 }, // ชื่อ - นามสกุล
    { wch: 24 }, // เลขที่คำสั่งซื้อ
    { wch: 24 }, // รหัสผ้า
    { wch: 13 }, // เข้ามุม
    { wch: 11 }, // ช่องทางขาย
    { wch: 10 }, // ส่งขนส่ง
    { wch: 11 }, // สั่งวันที่
    { wch: 12 }, // ส่งไม่เกิน
    { wch: 10 }  // เซลล์
  ];

  // Sheet 2: Fabric & Worker Production Summary
  const summaryRows = [
    ['สรุปยอดการผลิตโซฟาตัวแอล', titleText],
    ['รวมทั้งหมด (ตัว)', approved.length],
    [],
    ['สรุปตามรหัสผ้า', 'จำนวน (ตัว)', 'แอลซ้าย', 'แอลขวา']
  ];

  const fabMap = {};
  approved.forEach(o => {
    const f = o.fabric_code || 'ไม่ระบุผ้า';
    if (!fabMap[f]) fabMap[f] = { total: 0, left: 0, right: 0 };
    fabMap[f].total += 1;
    if (String(o.corner || '').includes('ซ้าย')) fabMap[f].left += 1;
    if (String(o.corner || '').includes('ขวา')) fabMap[f].right += 1;
  });
  Object.entries(fabMap)
    .sort((a, b) => b[1].total - a[1].total)
    .forEach(([f, st]) => summaryRows.push([f, st.total, st.left, st.right]));

  summaryRows.push([], ['สรุปตามทีมช่าง (งานผลิต)', 'จำนวน (ตัว)']);
  const workMap = {};
  approved.forEach(o => {
    const w = o.worker || 'ยังไม่ระบุช่าง';
    workMap[w] = (workMap[w] || 0) + 1;
  });
  Object.entries(workMap).forEach(([w, c]) => summaryRows.push([w, c]));

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 12 }, { wch: 12 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'แผนผลิตโซฟาตัวแอล');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปผ้าและช่าง');

  const todayStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `QueenCosy_LShape_Plan_${todayStamp}.xlsx`);
  showToast(`📊 ส่งออกไฟล์ Excel (${approved.length} รายการ) สำเร็จแล้ว!`, 'success');
}

// =============================================================================
// 7. MANUAL ADD MODAL & SETTINGS MODAL (WORKERS & FABRIC CODES)
// =============================================================================

function openManualOrderModal(targetStatus = 'PENDING') {
  document.getElementById('manual-target-status').value = targetStatus;
  document.getElementById('manual-worker').value = '';
  document.getElementById('manual-customer').value = '';
  document.getElementById('manual-order-id').value = '';
  document.getElementById('manual-fabric').value = '';
  document.getElementById('manual-corner').value = 'แอลซ้าย';
  document.getElementById('manual-platform').value = 'TikTok';
  document.getElementById('manual-carrier').value = 'Best';
  document.getElementById('manual-order-date').value = '';
  document.getElementById('manual-ship-by').value = '';
  document.getElementById('manual-seller').value = '';
  document.getElementById('modal-manual-order').classList.add('open');
}

function closeManualOrderModal() {
  document.getElementById('modal-manual-order').classList.remove('open');
}

function submitManualOrder() {
  const customer = document.getElementById('manual-customer').value.trim();
  if (!customer) {
    alert('กรุณากรอกชื่อ-นามสกุลลูกค้าก่อนครับ');
    return;
  }
  const targetStatus = document.getElementById('manual-target-status').value || 'PENDING';
  const corner = document.getElementById('manual-corner').value;
  const shipRaw = document.getElementById('manual-ship-by').value.trim();
  const shipInfo = PlannerEngine.parseAndFormatThaiShortDate(shipRaw);
  const ordDateRaw = document.getElementById('manual-order-date').value.trim();
  const ordDateInfo = PlannerEngine.parseAndFormatThaiShortDate(ordDateRaw);
  const rawFabric = document.getElementById('manual-fabric').value.trim();

  const nowIso = new Date().toISOString();
  const recInfo = PlannerEngine.getBangkokDateParts(nowIso);

  const newOrd = {
    id: `ORD-MAN-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    status: targetStatus,
    worker: document.getElementById('manual-worker').value.trim(),
    customer_name: customer,
    province: '',
    customer_display: customer,
    order_id: document.getElementById('manual-order-id').value.trim(),
    tracking_id: '',
    product_name: 'เพิ่มรายการด้วยตนเอง',
    variant_raw: rawFabric,
    fabric_code: PlannerEngine.matchFabricCode(rawFabric, '', STATE.fabricCodes),
    is_lshape: corner.includes('แอล'),
    corner,
    qty: 1,
    platform: document.getElementById('manual-platform').value,
    carrier: document.getElementById('manual-carrier').value,
    order_date_iso: ordDateInfo.iso,
    order_date_display: ordDateInfo.shortThai || ordDateRaw,
    ship_by_iso: shipInfo.iso,
    ship_by_display: shipInfo.shortThai || shipRaw,
    received_date_iso: recInfo.dateIso,
    received_date_display: recInfo.dateThai,
    received_time_display: recInfo.timeThai,
    seller: document.getElementById('manual-seller').value.trim(),
    source_file: 'กรอกเองหน้าเว็บ',
    source_channel: 'WEB_MANUAL',
    created_at: nowIso,
    updated_at: nowIso
  };

  STATE.orders.unshift(newOrd);
  saveLocalState();
  PlannerEngine.saveOrderToCloud(newOrd).catch(() => {});
  closeManualOrderModal();
  renderAll();
  showToast(`เพิ่มรายการ "${newOrd.customer_display}" เรียบร้อยแล้ว`, 'success');
}

function openSettingsModal() {
  renderSettingsModal();
  document.getElementById('modal-settings').classList.add('open');
}

function closeSettingsModal() {
  document.getElementById('modal-settings').classList.remove('open');
}

function renderSettingsModal() {
  const workersEl = document.getElementById('settings-workers-list');
  if (workersEl) {
    workersEl.innerHTML = STATE.workers.map((w, idx) => `
      <span class="worker-chip">
        👷 ${escapeHtml(w)}
        <button type="button" onclick="removeWorker(${idx})" title="ลบ">×</button>
      </span>
    `).join('');
  }

  const fabEl = document.getElementById('settings-fabrics-list');
  if (fabEl) {
    fabEl.innerHTML = STATE.fabricCodes.map((f, idx) => `
      <div class="fabric-row-item">
        <div>
          <div style="font-weight: 700; font-size: 13px;">${escapeHtml(f.code)}</div>
          <div style="font-size: 11px; color: var(--text-muted);">คำค้นจับคู่: ${escapeHtml((f.aliases || []).join(', '))}</div>
        </div>
        <button type="button" class="btn btn-outline btn-xs" style="color: #b91c1c;" onclick="removeFabricCode(${idx})">ลบ</button>
      </div>
    `).join('');
  }
}

function addWorker() {
  const input = document.getElementById('new-worker-input');
  const name = (input?.value || '').trim();
  if (!name) return;
  if (!STATE.workers.includes(name)) {
    STATE.workers.push(name);
    saveLocalState();
    PlannerEngine.saveCloudConfig({ workers: STATE.workers }).catch(() => {});
    refreshDatalists();
    renderSettingsModal();
    renderAll();
    showToast(`เพิ่มทีมช่าง "${name}" แล้ว`, 'success');
  }
  if (input) input.value = '';
}

function removeWorker(idx) {
  STATE.workers.splice(idx, 1);
  saveLocalState();
  PlannerEngine.saveCloudConfig({ workers: STATE.workers }).catch(() => {});
  refreshDatalists();
  renderSettingsModal();
  renderAll();
}

function addFabricCode() {
  const codeInput = document.getElementById('new-fabric-code');
  const aliasInput = document.getElementById('new-fabric-aliases');
  const code = (codeInput?.value || '').trim();
  if (!code) {
    alert('กรุณากรอกรหัสผ้าก่อนครับ');
    return;
  }
  const aliases = (aliasInput?.value || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (!aliases.includes(code.toLowerCase())) aliases.push(code.toLowerCase());

  STATE.fabricCodes.unshift({ code, group: 'กำหนดเอง', aliases });
  saveLocalState();
  PlannerEngine.saveCloudConfig({ fabricCodes: STATE.fabricCodes }).catch(() => {});
  refreshDatalists();
  renderSettingsModal();
  if (codeInput) codeInput.value = '';
  if (aliasInput) aliasInput.value = '';
  showToast(`เพิ่มรหัสผ้า "${code}" แล้ว (ซิงค์ Cloud เรียบร้อย)`, 'success');
}

function removeFabricCode(idx) {
  STATE.fabricCodes.splice(idx, 1);
  saveLocalState();
  PlannerEngine.saveCloudConfig({ fabricCodes: STATE.fabricCodes }).catch(() => {});
  refreshDatalists();
  renderSettingsModal();
}

// =============================================================================
// 8. INITIALIZATION & DRAG-AND-DROP
// =============================================================================

document.addEventListener('DOMContentLoaded', () => {
  loadLocalState();
  refreshDatalists();
  renderAll();
  initSupabaseRealtime();

  // Drag & Drop PDFs anywhere on dropzone
  const dz = document.getElementById('pdf-dropzone');
  if (dz) {
    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('drag-over');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('drag-over');
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        processUploadedFiles(Array.from(files));
      }
    });
  }

  // Initial Cloud Sync
  syncFromCloud(true);
});
