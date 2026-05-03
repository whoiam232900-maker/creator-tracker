
  // ===== FIX: TARGET SYSTEM VARIABLES =====
let targetConfig = null;
let targetProgressAnim = null;

/* ══════════════════════════════════════════
   STATE
══════════════════════════════════════════ */
let trackingFields = [];
let entries        = [];
let editIndex      = -1;
let graphField     = null;

// Graph pan/zoom
const graphView = { panX:0, panY:0, zoom:1, dragging:false, lastX:0, lastY:0, touchDist:0, touchMidX:0 };

// Timer
let timerSeconds    = 0;
let timerInterval   = null;
let timerRunning    = false;
let timerStartStamp = null;

// Context menu
let ctxFieldId = null;

// Onboarding temp fields
let obFields = [];

/* ══════════════════════════════════════════
   CURRENCY UTILITY — SINGLE SOURCE OF TRUTH
   formatNumberWithCurrency(value, currency)
══════════════════════════════════════════ */
function formatNumberWithCurrency(value, currency) {
  const num = parseFloat(value);
  if (isNaN(num)) return '0';

  const formatted = num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });

  return currency ? `${currency} ${formatted}` : formatted;
}

/* ══════════════════════════════════════════
   STORAGE
══════════════════════════════════════════ */
function loadFromStorage() {
  try { trackingFields = JSON.parse(localStorage.getItem('ct_fields') || '[]'); } catch { trackingFields = []; }
  try { entries        = JSON.parse(localStorage.getItem('ct_entries') || '[]'); } catch { entries = []; }
}
function saveFields()  { localStorage.setItem('ct_fields',  JSON.stringify(trackingFields)); }
function saveEntries() { localStorage.setItem('ct_entries', JSON.stringify(entries)); }
function loadTimerState() {
  try {
    const t = JSON.parse(localStorage.getItem('ct_timer') || 'null');
    if (!t) return;
    timerSeconds = t.seconds || 0;
    if (t.running && t.stamp) {
      const elapsed = Math.floor((Date.now() - t.stamp) / 1000);
      timerSeconds += elapsed;
      timerRunning = true;
      timerStartStamp = Date.now();
      timerInterval = setInterval(timerTick, 1000);
    }
    renderTimerDisplay();
    updateTimerUI();
  } catch {}
}

// ===== FIX: TARGET STORAGE =====
function saveTargetConfig() {
  localStorage.setItem('ct_target', JSON.stringify(targetConfig));
}

function loadTargetConfig() {
  try {
    targetConfig = JSON.parse(localStorage.getItem('ct_target') || 'null');
  } catch {
    targetConfig = null;
  }
}

function saveTimerState() {
  localStorage.setItem('ct_timer', JSON.stringify({
    seconds: timerSeconds, running: timerRunning,
    stamp: timerRunning ? (timerStartStamp || Date.now()) : null
  }));
}

/* ══════════════════════════════════════════
   UTILS
══════════════════════════════════════════ */
function uid()    { return 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2,6); }
function todayStr(){ return new Date().toISOString().slice(0,10); }
function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function formatDate(d) {
  if (!d) return '';
  const [y,m,day] = d.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m)-1]} ${parseInt(day)}, ${y}`;
}
function numFields() { return trackingFields.filter(f => f.type === 'number'); }

/* ══════════════════════════════════════════
   ONBOARDING
══════════════════════════════════════════ */
function obGetStarted() {
  document.getElementById('ob-phase1').style.display = 'none';
  document.getElementById('ob-phase2').style.display = '';
  obFields = [
    { id: uid(), name: 'Hours',     type: 'number' },
    { id: uid(), name: 'Work Done', type: 'text'   }
  ];
  renderObFields();
}


function obBack() {
  document.getElementById('ob-phase2').style.display = 'none';
  document.getElementById('ob-phase1').style.display = '';
}

function obAddFieldRow() {
  obFields.push({ id: uid(), name: '', type: 'number' });
  renderObFields();
}

function obRemoveField(idx) {
  if (obFields.length <= 1) { showToast('Keep at least one field', 'error'); return; }
  obFields.splice(idx, 1);
  renderObFields();
}

function renderObFields() {
  const list = document.getElementById('ob-fields-list');
  list.innerHTML = '';
  obFields.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'ob-field-row';
    row.innerHTML = `
      <input type="text" placeholder="Field name (e.g. Hours)" value="${escHtml(f.name)}"
        oninput="obFields[${i}].name=this.value" maxlength="40"/>
      <select onchange="obFields[${i}].type=this.value">
        <option value="number" ${f.type==='number'?'selected':''}>Number</option>
        <option value="text"   ${f.type==='text'  ?'selected':''}>Text</option>
      </select>
      <button class="ob-remove" onclick="obRemoveField(${i})"><i class="fa-solid fa-xmark"></i></button>`;
    list.appendChild(row);
  });
}

function obFinish() {
  const valid = obFields.filter(f => f.name.trim() !== '');
  if (valid.length === 0) { showToast('Add at least one named field', 'error'); return; }
trackingFields = valid.map(f => ({
  id: f.id,
  name: f.name.trim(),
  type: f.type
}));

saveFields();

// 🔥 force reload from storage (IMPORTANT)
loadFromStorage();

showApp();
}

window.obFinish = obFinish;

function checkOnboarding() {
  loadFromStorage(); // 🔥 ensure fresh data

  if (!trackingFields || trackingFields.length === 0) {
    // Show onboarding
document.getElementById('onboarding-screen').style.display = 'flex';
document.getElementById('app-screen').style.display = 'none';

// 🔥 RESET ALL ONBOARDING STATES
document.getElementById('ob-phase1').style.display = 'block';
document.getElementById('ob-phase2').style.display = 'none';
document.getElementById('ob-ai-step1').style.display = 'none';
document.getElementById('ob-ai-step2').style.display = 'none';
  } else {
    showApp();
  }
}


function showApp() {
  document.getElementById('onboarding-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = '';
  // Ensure dashboard is the active tab on app load
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('tab-active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  showTab('dashboard');
  initGraphField();
  render();
  renderDynamicForm();
  renderTimerTargetSelect();
  renderTargetFieldSelect();
  populateTargetForm();
}

/* ══════════════════════════════════════════
   TRACKING FIELDS CRUD
══════════════════════════════════════════ */
function openAddFieldModal() {
  document.getElementById('field-modal-title').textContent = 'Add Tracking Field';
  document.getElementById('field-modal-name').value = '';
  document.getElementById('field-modal-type').value = 'number';
  document.getElementById('field-modal-name').dataset.editId = '';
  document.getElementById('field-modal-overlay').classList.add('open');
  setTimeout(() => document.getElementById('field-modal-name').focus(), 100);
}

function openEditFieldModal(fid) {
  const f = trackingFields.find(x => x.id === fid);
  if (!f) return;
  document.getElementById('field-modal-title').textContent = 'Edit Field';
  document.getElementById('field-modal-name').value = f.name;
  document.getElementById('field-modal-type').value = f.type;
  const isNumber = f.type === 'number';
  const currencyBox = document.getElementById('currency-options');
  currencyBox.style.display = isNumber ? 'block' : 'none';
 
if (isNumber) { 
    // FIX: Use '' (None) as fallback — don't force '₹' when currency was never set
    document.getElementById('field-currency').value = f.currency || '';
  }

  document.getElementById('field-modal-name').dataset.editId = fid;
  document.getElementById('field-modal-overlay').classList.add('open');
  setTimeout(() => document.getElementById('field-modal-name').focus(), 100);
}

function saveFieldModal() {
  const name = document.getElementById('field-modal-name').value.trim();
  const type = document.getElementById('field-modal-type').value;
  const editId = document.getElementById('field-modal-name').dataset.editId;
  if (!name) { showToast('Field name cannot be empty', 'error'); return; }

    // Only read currency for number fields; text fields always get null
  const currency = type === 'number'
    ? (document.getElementById('field-currency')?.value || '')
    : null;

  if (editId) {
    // FIX: Now saves name, type AND currency on edit
    const f = trackingFields.find(x => x.id === editId);
    if (f) {
      f.name     = name;
      f.type     = type;
      f.currency = currency; // ← was missing before
    }
    showToast('Field updated', 'success');
  } else {
  trackingFields.push({
  id: uid(),
  name,
  type,
  currency: currency
});
    showToast('Field added', 'success');
  }
  saveFields();
  closeFieldModal();
  initGraphField();
  renderFieldsManager();
  renderDynamicForm();
  renderStats();
  renderGraphTabs();
  renderTimerTargetSelect();
  renderTargetFieldSelect();
  populateTargetForm();
}


function closeFieldModal() {
  document.getElementById('field-modal-overlay').classList.remove('open');
}

function deleteField(fid) {
  openModal('Delete Field', 'Remove this field? Existing entry data for this field will be hidden but not erased.', () => {
    trackingFields = trackingFields.filter(f => f.id !== fid);
    saveFields();
    initGraphField();
    renderFieldsManager();
    renderDynamicForm();
    renderStats();
    renderGraph();
    renderGraphTabs();
    renderTimerTargetSelect();
    showToast('Field deleted', 'info');
    if (trackingFields.length === 0 && entries.length === 0) {
      document.getElementById('onboarding-screen').style.display = 'flex';
      document.getElementById('app-screen').style.display = 'none';
    }
  });
}


/* ══════════════════════════════════════════
   CONTEXT MENU
══════════════════════════════════════════ */
let longPressTimer = null;

function showCtxMenu(fid, x, y) {
  ctxFieldId = fid;
  const menu = document.getElementById('ctx-menu');
  menu.classList.add('open');
  const mx = Math.min(x, window.innerWidth - 180);
  const my = Math.min(y, window.innerHeight - 100);
  menu.style.left = mx + 'px';
  menu.style.top  = my + 'px';
}
function hideCtxMenu() { document.getElementById('ctx-menu').classList.remove('open'); ctxFieldId = null; }
function ctxEditField()   { const id = ctxFieldId; hideCtxMenu(); openEditFieldModal(id); }
function ctxDeleteField() { const id = ctxFieldId; hideCtxMenu(); deleteField(id); }
document.addEventListener('click',   e => { if (!e.target.closest('#ctx-menu')) hideCtxMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { hideCtxMenu(); closeModal(); closeFieldModal(); } });

function makeChipListeners(chip, fid) {
  chip.addEventListener('contextmenu', e => { e.preventDefault(); showCtxMenu(fid, e.clientX, e.clientY); });
  chip.addEventListener('touchstart',  e => {
    const t = e.touches[0];
    longPressTimer = setTimeout(() => showCtxMenu(fid, t.clientX, t.clientY), 500);
  }, { passive: true });
  chip.addEventListener('touchend',  () => clearTimeout(longPressTimer));
  chip.addEventListener('touchmove', () => clearTimeout(longPressTimer));
}

/* ══════════════════════════════════════════
   RENDER FIELDS MANAGER
══════════════════════════════════════════ */
function renderFieldsManager() {
  const el = document.getElementById('fields-manager');
  el.innerHTML = '';
  if (trackingFields.length === 0) {
    el.innerHTML = '<span class="no-fields-hint">No fields yet — add one above</span>';
    return;
  }
  trackingFields.forEach(f => {
    const chip = document.createElement('div');
    chip.className = 'field-chip';
    chip.title = 'Right-click or long-press to edit/delete';
    chip.innerHTML = `
      <span class="chip-name">${escHtml(f.name)}</span>
      <span class="chip-type ${f.type==='number'?'num':'txt'}">${f.type}</span>
      <span class="chip-hint">⋯</span>`;
    makeChipListeners(chip, f.id);
    el.appendChild(chip);
  });
}

function renderTargetFieldSelect() {
  const sel = document.getElementById('target-field');
  if (!sel) return;

  const prev = targetConfig ? targetConfig.field : sel.value;
  sel.innerHTML = '<option value="">Select field</option>';

  numFields().forEach(f => {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.name;
    if (f.id === prev) opt.selected = true;
    sel.appendChild(opt);
  });
}

function populateTargetForm() {
  renderTargetFieldSelect();

  const fieldEl = document.getElementById('target-field');
  const valueEl = document.getElementById('target-value');
  const typeEl  = document.getElementById('target-type');
  if (!fieldEl || !valueEl || !typeEl) return;

  fieldEl.value = targetConfig ? targetConfig.field : fieldEl.value;
  valueEl.value = targetConfig ? targetConfig.value : '';
  typeEl.value  = targetConfig ? targetConfig.type : 'daily';
}

function saveTarget() {
  const field = document.getElementById('target-field').value;
  const value = Number(document.getElementById('target-value').value);
  const type  = document.getElementById('target-type').value;
  const fieldExists = numFields().some(f => f.id === field);

  if (!fieldExists) { showToast('Choose a number field', 'error'); return; }
  if (!Number.isFinite(value) || value <= 0) { showToast('Enter a valid target value', 'error'); return; }

  targetConfig = { field, value, type };
  saveTargetConfig();
  renderTargetProgress();
  showToast('Target saved', 'success');
}

function targetDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function targetWeekStart(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function targetEntryInPeriod(entry, type) {
  const parts = String(entry.date || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return false;

  const entryDate = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = new Date();

  if (type === 'daily') return targetDateKey(entryDate) === targetDateKey(today);

  const start = targetWeekStart(today);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  return entryDate >= start && entryDate < end;
}

function getTargetCurrentValue(config) {
  return entries.reduce((sum, e) => {
    if (!targetEntryInPeriod(e, config.type)) return sum;
    const value = e.fields ? Number(e.fields[config.field]) : NaN;
    return Number.isFinite(value) ? sum + value : sum;
  }, 0);
}

function formatTargetValue(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num % 1 === 0 ? String(num) : num.toFixed(2);
}

function getTargetFeedback(progress) {
  if (progress < 50) return "You're falling behind";
  if (progress < 100) return "You're doing good";
  return 'Target achieved';
}

function animateTargetProgress(progress, barProgress) {
  const percentEl = document.getElementById('target-progress-percent');
  const fillEl = document.getElementById('target-progress-fill');
  if (!percentEl || !fillEl) return;

  if (targetProgressAnim) cancelAnimationFrame(targetProgressAnim);

  const duration = 700;
  const start = performance.now();

  fillEl.style.width = '0%';
  percentEl.textContent = '0%';

  function step(now) {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);

    fillEl.style.width = (barProgress * eased).toFixed(2) + '%';
    percentEl.textContent = Math.round(progress * eased) + '%';

    if (t < 1) targetProgressAnim = requestAnimationFrame(step);
    else {
      fillEl.style.width = barProgress + '%';
      percentEl.textContent = Math.round(progress) + '%';
      targetProgressAnim = null;
    }
  }

  targetProgressAnim = requestAnimationFrame(step);
}

function renderTargetProgress() {
  // 🚫 TEMP DISABLE TARGET SYSTEM
  const card = document.getElementById('target-progress-card');
  if (card) card.style.display = 'none';

  const metaEl = document.getElementById('target-progress-meta');
  const currentEl = document.getElementById('target-progress-current');
  const feedbackEl = document.getElementById('target-progress-feedback');
  const percentEl = document.getElementById('target-progress-percent');
  const fillEl = document.getElementById('target-progress-fill');
  const field = targetConfig ? numFields().find(f => f.id === targetConfig.field) : null;

  if (!targetConfig || !field) {
    card.className = 'card target-progress-card is-empty';
    metaEl.textContent = 'Set a target in Settings';
    currentEl.textContent = '0 / 0';
    feedbackEl.textContent = 'No target set';
    percentEl.textContent = '0%';
    fillEl.style.width = '0%';
    return;
  }

  const current = getTargetCurrentValue(targetConfig);
  const target = Number(targetConfig.value);
  const progress = target > 0 ? Math.max(0, (current / target) * 100) : 0;
  const barProgress = Math.min(progress, 100);
  const period = targetConfig.type === 'daily' ? 'today' : 'this week';

  card.className = 'card target-progress-card ' + (progress >= 100 ? 'is-done' : progress >= 50 ? 'is-mid' : 'is-low');
  metaEl.textContent = `${field.name} - ${targetConfig.type}`;
  currentEl.textContent = `${formatTargetValue(current)} / ${formatTargetValue(target)} ${field.name} ${period}`;
  feedbackEl.textContent = getTargetFeedback(progress);

  animateTargetProgress(progress, barProgress);
}

/* ══════════════════════════════════════════
   RENDER DYNAMIC FORM
══════════════════════════════════════════ */
function renderDynamicForm() {
  const container = document.getElementById('dynamic-form-fields');
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'form-grid';

  // Date (always first)
  const dateGroup = document.createElement('div');
  dateGroup.className = 'form-group';
  dateGroup.innerHTML = `<label>Date</label><input type="date" id="field-date" value="${todayStr()}"/>`;
  grid.appendChild(dateGroup);

  // Dynamic fields
  trackingFields.forEach(f => {
    const group = document.createElement('div');
    group.className = 'form-group';
    if (f.type === 'number') {
      group.innerHTML = `<label>${escHtml(f.name)}</label>
        <input type="number" id="dynfield-${f.id}" placeholder="0" min="0" step="any"/>`;
    } else {
      group.innerHTML = `<label>${escHtml(f.name)}</label>
        <input type="text" id="dynfield-${f.id}" placeholder="Enter text..." maxlength="150"/>
        <span class="char-counter" id="cc-${f.id}">0 / 150</span>`;
    }
    grid.appendChild(group);
  });

  container.appendChild(grid);

  // Attach char counters
  trackingFields.filter(f => f.type === 'text').forEach(f => {
    const inp = document.getElementById(`dynfield-${f.id}`);
    const cc  = document.getElementById(`cc-${f.id}`);
    if (inp && cc) {
      inp.addEventListener('input', () => {
        const len = inp.value.length;
        cc.textContent = `${len} / 150`;
        cc.className = 'char-counter' + (len > 130 ? ' warn' : '') + (len >= 150 ? ' over' : '');
      });
    }
  });
}

/* ══════════════════════════════════════════
   ENTRY CRUD
══════════════════════════════════════════ */
function validateForm() {
  let valid = true;
  document.querySelectorAll('.error').forEach(el => el.classList.remove('error'));

  const dateEl = document.getElementById('field-date');
  if (!dateEl || !dateEl.value) { if(dateEl) dateEl.classList.add('error'); valid = false; }

  trackingFields.forEach(f => {
    const el = document.getElementById(`dynfield-${f.id}`);
    if (!el) return;
    if (f.type === 'number') {
      const v = el.value.trim();
      if (v === '' || isNaN(parseFloat(v)) || parseFloat(v) < 0) {
        el.classList.add('error'); valid = false;
      }
    } else {
      if (el.value.length > 150) { el.classList.add('error'); valid = false; }
    }
  });

  if (!valid) showToast('Fill all fields with valid values', 'error');
  return valid;
}

function saveEntry() {
  if (!validateForm()) return;
  const fields = {};
  trackingFields.forEach(f => {
    const el = document.getElementById(`dynfield-${f.id}`);
    if (!el) return;
    fields[f.id] = f.type === 'number' ? parseFloat(el.value) : el.value.trim();
  });

  const entry = {
    id:     editIndex >= 0 ? entries[editIndex].id : Date.now(),
    date:   document.getElementById('field-date').value,
    fields
  };

  if (editIndex >= 0) { entries[editIndex] = entry; showToast('Entry updated ✓', 'success'); }
  else                { entries.push(entry);         showToast('Entry logged ✓',   'success'); }

  saveEntries();
  resetForm();
  render();
}

function deleteEntry(idx) {
  openModal('Delete Entry', 'Remove this entry permanently? This cannot be undone.', () => {
    entries.splice(idx, 1);
    saveEntries();
    render();
    showToast('Entry deleted', 'info');
  });
}

function editEntry(idx) {
  const e = entries[idx];
  editIndex = idx;
  showTab('dashboard'); // ensure form is visible
  const dateEl = document.getElementById('field-date');
  if (dateEl) dateEl.value = e.date;
  trackingFields.forEach(f => {
    const el = document.getElementById(`dynfield-${f.id}`);
    if (!el) return;
    el.value = e.fields && e.fields[f.id] !== undefined ? e.fields[f.id] : '';
    if (f.type === 'text') {
      const cc = document.getElementById(`cc-${f.id}`);
      if (cc) { const len = el.value.length; cc.textContent = `${len} / 150`; }
    }
  });
  document.getElementById('edit-banner').classList.add('active');
  document.getElementById('save-btn-label').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes';
  document.getElementById('entry-form-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('Editing entry — modify and save', 'info');
}

function cancelEdit() { resetForm(); showToast('Edit cancelled', 'info'); }

function resetForm() {
  editIndex = -1;
  const dateEl = document.getElementById('field-date');
  if (dateEl) dateEl.value = todayStr();
  trackingFields.forEach(f => {
    const el = document.getElementById(`dynfield-${f.id}`);
    if (el) { el.value = ''; el.classList.remove('error'); }
    if (f.type === 'text') {
      const cc = document.getElementById(`cc-${f.id}`);
      if (cc) { cc.textContent = '0 / 150'; cc.className = 'char-counter'; }
    }
  });
  document.getElementById('edit-banner').classList.remove('active');
  document.getElementById('save-btn-label').innerHTML = '<i class="fa-solid fa-plus"></i> Log Entry';
}

function confirmClearAll() {
  openModal('Clear All Data', 'Permanently delete ALL entries and fields? This cannot be undone.', () => {
    entries = []; trackingFields = [];
    saveEntries(); saveFields();
    targetConfig = null;
    localStorage.removeItem('ct_target');
    localStorage.removeItem('ct_timer');
    timerReset();
    document.getElementById('onboarding-screen').style.display = 'flex';
    document.getElementById('app-screen').style.display = 'none';
    showToast('All data cleared', 'info');
  });
}

/* ══════════════════════════════════════════
   RENDER
══════════════════════════════════════════ */
function render() {
  renderFieldsManager();
  renderStats();
  renderGraph();
  renderInsight();
  renderEntries();
  renderTargetProgress();
}

function renderStats() {
  const grid = document.getElementById('stats-grid');
  grid.innerHTML = '';

  const addStat = (label, rawValue, sub, currency = '') => {
    const card = document.createElement('div');
    card.className = 'stat-card';

    const displayVal = formatNumberWithCurrency(rawValue, currency);

card.innerHTML = `
  <div class="stat-label">${label}</div>

  <div class="stat-value"
       data-raw-value="${rawValue}"
       data-currency="${currency}">
       ${currency ? currency + ' 0' : '0'}
  </div>

  <div class="stat-sub">${sub}</div>
`;

    grid.appendChild(card);
  };

  addStat('Sessions', entries.length, 'logged entries');

  numFields().forEach(f => {
    const total = entries.reduce(
      (s, e) => s + (e.fields && !isNaN(e.fields[f.id]) ? Number(e.fields[f.id]) : 0),
      0
    );

    addStat('Total ' + f.name, total, 'all sessions', f.currency || '');
  });
}

/* ── GRAPH ── */
function initGraphField() {
  const nf = numFields();
  if (nf.length > 0 && (!graphField || !nf.find(f => f.id === graphField))) {
    graphField = nf[0].id;
  } else if (nf.length === 0) {
    graphField = null;
  }
}

function renderGraphTabs() {
  const tabs = document.getElementById('graph-tabs');
  tabs.innerHTML = '';
  numFields().forEach(f => {
    const tab = document.createElement('button');
    tab.className = 'graph-tab' + (f.id === graphField ? ' active' : '');
    tab.textContent = f.name;
    tab.onclick = () => { graphField = f.id; graphResetView(); renderGraphTabs(); renderGraph(); };
    tabs.appendChild(tab);
  });
}

function graphResetView() {
  graphView.panX = 0; graphView.panY = 0; graphView.zoom = 1;
  renderGraph();
}

function renderGraph(progress = 1) {
  renderGraphTabs();
  const canvas = document.getElementById('graph');
  const emptyEl = document.getElementById('graph-empty');
  const ctx = canvas.getContext('2d');

  const sorted = [...entries]
    .filter(e => graphField && e.fields && !isNaN(Number(e.fields[graphField])))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length === 0 || !graphField) {
    emptyEl.style.display = 'flex';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  emptyEl.style.display = 'none';

  const wrap = document.getElementById('graph-wrap');
  const W = wrap.offsetWidth || 800;
  const H = wrap.offsetHeight || 200;
  canvas.width  = W * devicePixelRatio;
  canvas.height = H * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  
  const fieldObj = trackingFields.find(f => f.id === graphField);
  const currency = fieldObj?.currency || '';
  const vals   = sorted.map(e => Number(e.fields[graphField]));
  const maxVal = Math.max(...vals, 1);
  const pad    = { top:18, bottom:32, left:16, right:16 };
  const plotW  = W - pad.left - pad.right;
  const plotH  = H - pad.top  - pad.bottom;
  const baseline = pad.top + plotH; // Y of the bottom baseline

  const zoom  = Math.max(0.5, Math.min(8, graphView.zoom));
  const xStep = plotW * zoom / Math.max(sorted.length - 1, 1);

  // Interpolate Y from baseline (progress=0) to actual value (progress=1)
  const naturalPts = vals.map((v, i) => {
    const targetY = pad.top + plotH - (v / maxVal) * plotH;
    const animY   = baseline - (baseline - targetY) * progress;
    return {
      x: pad.left + i * xStep,
      y: animY
    };
  });

  const pts = naturalPts.map(p => ({
    x: p.x + graphView.panX,
    y: p.y + graphView.panY
  }));

  const inView = pts.filter(p => p.x >= pad.left - 20 && p.x <= W - pad.right + 20);
  if (inView.length === 0) { ctx.clearRect(0,0,W,H); return; }

  // Dynamic label colour for light/dark modes
  const labelColor = getComputedStyle(document.body).getPropertyValue('--text-dim');

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.left, 0, plotW, H);
  ctx.clip();

  // Gradient fill
  const grad = ctx.createLinearGradient(0, pad.top, 0, H - pad.bottom);
  grad.addColorStop(0, 'rgba(61,220,132,0.22)');
  grad.addColorStop(1, 'rgba(61,220,132,0.01)');

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const mx = (pts[i-1].x + pts[i].x) / 2;
    ctx.bezierCurveTo(mx, pts[i-1].y, mx, pts[i].y, pts[i].x, pts[i].y);
  }
  ctx.lineTo(pts[pts.length-1].x, H - pad.bottom + graphView.panY);
  ctx.lineTo(pts[0].x, H - pad.bottom + graphView.panY);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const mx = (pts[i-1].x + pts[i].x) / 2;
    ctx.bezierCurveTo(mx, pts[i-1].y, mx, pts[i].y, pts[i].x, pts[i].y);
  }
  ctx.strokeStyle = '#3ddc84';
  ctx.lineWidth = 2.5;
  ctx.shadowColor = '#3ddc84';
  ctx.shadowBlur  = 8;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Dots + labels
  pts.forEach((p, i) => {
    if (p.x < pad.left - 8 || p.x > W - pad.right + 8) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#3ddc84';
    ctx.fill();

    const label = sorted[i].date.slice(5);
    ctx.fillStyle = labelColor;
    ctx.font = '10px "Space Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, p.x, Math.min(H - pad.bottom + graphView.panY + 16, H - 4));
  });

  ctx.restore();
}

/* Graph pan/zoom event listeners */
function initGraphEvents() {
  const wrap = document.getElementById('graph-wrap');

  wrap.addEventListener('mousedown', e => {
    graphView.dragging = true; graphView.lastX = e.clientX; graphView.lastY = e.clientY;
    wrap.classList.add('dragging');
  });
  window.addEventListener('mousemove', e => {
    if (!graphView.dragging) return;
    graphView.panX += e.clientX - graphView.lastX;
    graphView.panY += e.clientY - graphView.lastY;
    graphView.lastX = e.clientX; graphView.lastY = e.clientY;
    renderGraph();
  });
  window.addEventListener('mouseup', () => {
    graphView.dragging = false;
    document.getElementById('graph-wrap').classList.remove('dragging');
  });

  wrap.addEventListener('wheel', e => {
    e.preventDefault();
    const rect = wrap.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newZoom = Math.max(0.5, Math.min(8, graphView.zoom * factor));
    graphView.panX = cx + (graphView.panX - cx) * (newZoom / graphView.zoom);
    graphView.zoom = newZoom;
    renderGraph();
  }, { passive: false });

  // Touch pan + pinch zoom
  let t1 = null, t2 = null;
  wrap.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      t1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      t1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      t2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
      graphView.touchDist = Math.hypot(t2.x - t1.x, t2.y - t1.y);
    }
  }, { passive: true });

  wrap.addEventListener('touchmove', e => {
    e.preventDefault();
    if (e.touches.length === 1 && t1) {
      const dx = e.touches[0].clientX - t1.x;
      const dy = e.touches[0].clientY - t1.y;
      graphView.panX += dx; graphView.panY += dy;
      t1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      renderGraph();
    } else if (e.touches.length === 2 && t1 && t2) {
      const nx1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const nx2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
      const newDist = Math.hypot(nx2.x - nx1.x, nx2.y - nx1.y);
      const factor = newDist / (graphView.touchDist || newDist);
      const midX = (nx1.x + nx2.x) / 2 - document.getElementById('graph-wrap').getBoundingClientRect().left;
      graphView.panX = midX + (graphView.panX - midX) * factor;
      graphView.zoom = Math.max(0.5, Math.min(8, graphView.zoom * factor));
      graphView.touchDist = newDist;
      t1 = nx1; t2 = nx2;
      renderGraph();
    }
  }, { passive: false });

  wrap.addEventListener('touchend', () => { t1 = null; t2 = null; });
}

/* ── INSIGHT ── */
function renderInsight() {
  const section = document.getElementById('insight-section');
  const textEl  = document.getElementById('insight-text');
  const nf      = numFields();
  if (entries.length < 2 || nf.length === 0) { section.style.display = 'none'; return; }
  section.style.display = '';

  const f      = nf[0];
  const sorted = [...entries]
    .filter(e => e.fields && !isNaN(Number(e.fields[f.id])))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) { section.style.display = 'none'; return; }

  const last = Number(sorted[sorted.length - 1].fields[f.id]);
  const prev = Number(sorted[sorted.length - 2].fields[f.id]);
  const diff = last - prev;
  const name = f.name;

  // Use formatNumberWithCurrency for all displayed values
  const fmtLast = formatNumberWithCurrency(last, f.currency || '');
  const fmtDiff = formatNumberWithCurrency(Math.abs(diff), f.currency || '');

  let msg = '';
  if (diff > 0) msg = `Your latest ${name} was ${last % 1 === 0 ? last : last.toFixed(2)}, up ${diff % 1 === 0 ? diff : diff.toFixed(2)} from the previous session. Great work! 🚀`;
  else if (diff < 0) msg = `Your latest ${name} was ${last % 1 === 0 ? last : last.toFixed(2)}, down ${Math.abs(diff) % 1 === 0 ? Math.abs(diff) : Math.abs(diff).toFixed(2)} from last time. Push a little harder next session.`;
  else msg = `Consistent! Same ${name} as your last session (${last % 1 === 0 ? last : last.toFixed(2)}). Staying steady is a win. 💪`;

  textEl.textContent = msg;
}

/* ── ENTRIES ── */
function renderEntries() {
  const container = document.getElementById('entries-container');
  if (entries.length === 0) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon"><i class="fa-regular fa-folder-open" style="font-size:2.2rem;opacity:0.35;color:var(--text-muted)"></i></div><div>No entries yet — log your first session above.</div></div>`;
    return;
  }
  const sorted = entries.map((e, i) => ({ ...e, _idx: i }))
                        .sort((a, b) => b.date.localeCompare(a.date));
  container.innerHTML = '';

  sorted.forEach(e => {
    const idx  = e._idx;
    const card = document.createElement('div');
    card.className = 'entry-card';

    const fieldsHTML = trackingFields.map(f => {
      const val = e.fields ? e.fields[f.id] : undefined;
      if (val === undefined || val === '') return '';
      const cls = f.type === 'number' ? 'num' : 'txt';

    // FIX: Single unified call — handles currency presence/absence + decimals
    const disp = f.type === 'number'
     ? formatNumberWithCurrency(val, f.currency || '')
     : escHtml(String(val));

     // value is deleted here

      return `<div class="entry-field">
        <span class="entry-field-label">${escHtml(f.name)}</span>
        <span class="entry-field-val ${cls}">${disp}</span>
      </div>`;
    }).join('');

    card.innerHTML = `
      <div class="entry-header">
        <span class="entry-date">${formatDate(e.date)}</span>
        <span class="entry-id">#${String(e.id).slice(-6)}</span>
      </div>
      ${fieldsHTML ? `<div class="entry-fields">${fieldsHTML}</div>` : ''}
      <div class="entry-actions">
        <button class="btn btn-yellow" onclick="editEntry(${idx})"><i class="fa-solid fa-pen-to-square"></i> Edit</button>
        <button class="btn btn-red"    onclick="deleteEntry(${idx})"><i class="fa-solid fa-trash-can"></i> Delete</button>
      </div>`;
    container.appendChild(card);
  });
}

/* ══════════════════════════════════════════
   TIMER
══════════════════════════════════════════ */
function renderTimerTargetSelect() {
  const sel = document.getElementById('timer-target-field');
  const prev = sel.value;
  sel.innerHTML = '<option value="">— select field —</option>';
  numFields().forEach(f => {
    const opt = document.createElement('option');
    opt.value = f.id; opt.textContent = f.name;
    if (f.id === prev) opt.selected = true;
    sel.appendChild(opt);
  });
  if (!sel.value && numFields().length > 0) sel.value = numFields()[0].id;
}

function timerTick() { timerSeconds++; renderTimerDisplay(); saveTimerState(); }

function renderTimerDisplay() {
  const h = Math.floor(timerSeconds / 3600);
  const m = Math.floor((timerSeconds % 3600) / 60);
  const s = timerSeconds % 60;
  const el = document.getElementById('timer-display');
  if (el) {
    el.textContent = [h,m,s].map(v => String(v).padStart(2,'0')).join(':');
    el.classList.toggle('running', timerRunning);
  }
}

function updateTimerUI() {
  const startBtn = document.getElementById('btn-timer-start');
  const pauseBtn = document.getElementById('btn-timer-pause');
  const statusEl = document.getElementById('timer-status');
  if (!startBtn) return;
  if (timerRunning) {
    startBtn.style.display = 'none'; pauseBtn.style.display = '';
    statusEl.textContent = 'Timer running…';
  } else {
    startBtn.style.display = ''; pauseBtn.style.display = 'none';
    statusEl.textContent = timerSeconds > 0 ? 'Timer paused' : 'Ready to track';
  }
}

function timerStart() {
  if (timerRunning) return;
  timerRunning = true; timerStartStamp = Date.now();
  timerInterval = setInterval(timerTick, 1000);
  updateTimerUI(); saveTimerState();
}

function timerPause() {
  if (!timerRunning) return;
  timerRunning = false; clearInterval(timerInterval); timerInterval = null;
  updateTimerUI(); saveTimerState();
}

function timerReset() {
  timerPause(); timerSeconds = 0;
  renderTimerDisplay(); updateTimerUI();
  localStorage.removeItem('ct_timer');
  showToast('Timer reset', 'info');
}

function timerAddToForm() {
  const sel = document.getElementById('timer-target-field');
  const fid = sel ? sel.value : '';
  if (!fid) { showToast('Select a target field first', 'error'); return; }
  const f   = trackingFields.find(x => x.id === fid);
  if (!f || f.type !== 'number') { showToast('Target field must be a Number type', 'error'); return; }
  const el  = document.getElementById(`dynfield-${fid}`);
  if (!el)  { showToast('Form field not found — open the form first', 'error'); return; }
  const hrs   = timerSeconds / 3600;
  const exist = parseFloat(el.value) || 0;
  el.value    = (exist + hrs).toFixed(4);
  showToast(`Added ${hrs.toFixed(3)} to "${f.name}"`, 'success');
}

/* ══════════════════════════════════════════
   MODAL
══════════════════════════════════════════ */
let _modalCb = null;
function openModal(title, msg, onConfirm) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-msg').textContent   = msg;
  _modalCb = onConfirm;
  document.getElementById('modal-overlay').classList.add('open');
  document.getElementById('modal-confirm-btn').onclick = () => { closeModal(); if (_modalCb) _modalCb(); };
}
function closeModal() { document.getElementById('modal-overlay').classList.remove('open'); }

document.getElementById('modal-overlay').addEventListener('click', e => { if (e.target.id === 'modal-overlay') closeModal(); });
document.getElementById('field-modal-overlay').addEventListener('click', e => { if (e.target.id === 'field-modal-overlay') closeFieldModal(); });

/* ══════════════════════════════════════════
   TOAST
══════════════════════════════════════════ */
let _toastTimer = null;
function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.className = 'toast ' + type;
  const icon = type === 'success'
    ? '<i class="fa-solid fa-circle-check"></i>'
    : type === 'error'
    ? '<i class="fa-solid fa-circle-xmark"></i>'
    : '<i class="fa-solid fa-circle-info"></i>';
  el.innerHTML = icon + ' ' + escHtml(msg);
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

/* ══════════════════════════════════════════
   TAB SYSTEM — iOS GLASS SLIDER + SWIPE
══════════════════════════════════════════ */
const TABS_ORDER = ['dashboard', 'target', 'analytics', 'settings'];
let currentTabIndex = 0;

const TAB_LABELS = {
  dashboard: 'V2.3 · DASHBOARD',
  target:    'V2.3 · TARGET',
  analytics:  'V2.3 · ANALYTICS',
  settings:   'V2.3 · SETTINGS'
};

function updateSliderPill(tabId) {
  const pill = document.getElementById('tab-slider-pill');
  const btn  = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  const nav  = document.querySelector('.tab-nav');
  if (!pill || !btn || !nav) return;
  const navRect = nav.getBoundingClientRect();
  const btnRect = btn.getBoundingClientRect();
  const offset  = btnRect.left - navRect.left + nav.scrollLeft;
  pill.style.width     = btnRect.width + 'px';
  pill.style.transform = `translateX(${offset}px)`;
  btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function showTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => { p.classList.remove('tab-active'); });

  const panel = document.getElementById('tab-' + tabId);
  if (panel) { void panel.offsetWidth; panel.classList.add('tab-active'); }

  const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  if (btn) btn.classList.add('active');

  const subtitle = document.getElementById('header-subtitle');
  if (subtitle && TAB_LABELS[tabId]) subtitle.textContent = TAB_LABELS[tabId];

  const idx = TABS_ORDER.indexOf(tabId);
  if (idx !== -1) currentTabIndex = idx;

  requestAnimationFrame(() => updateSliderPill(tabId));

  if (tabId === 'analytics') {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { animateGraph(); animateStats(); });
    });
  }
}

/* — Swipe Gesture — */
(function initSwipe() {
  let sx = 0, sy = 0, active = false;
  const THRESHOLD = 52;
  const BLOCKED = '#graph-wrap,input,select,textarea,.toggle-switch,.ob-card,.modal,#ctx-menu';

  document.addEventListener('touchstart', e => {
    if (e.target.closest(BLOCKED)) { active = false; return; }
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    active = true;
  }, { passive: true });

  document.addEventListener('touchend', e => {
    if (!active) return;
    active = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < THRESHOLD || Math.abs(dy) > Math.abs(dx) * 0.75) return;
    if (dx < 0 && currentTabIndex < TABS_ORDER.length - 1) {
      currentTabIndex++;
      showTab(TABS_ORDER[currentTabIndex]);
    } else if (dx > 0 && currentTabIndex > 0) {
      currentTabIndex--;
      showTab(TABS_ORDER[currentTabIndex]);
    }
  }, { passive: true });
})();

/* ══════════════════════════════════════════
   COUNTER ANIMATION
══════════════════════════════════════════ */
function animateCounter(el, target, currency, duration) {
  const numTarget = parseFloat(target);

  if (!numTarget || numTarget === 0) {
    el.textContent = formatNumberWithCurrency(numTarget, currency);
    return;
  }

  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);

    const current = eased * numTarget;

    if (progress < 1) {
      // ✅ DURING animation → NO decimals
      const cleanValue = Math.floor(current);
      el.textContent = formatNumberWithCurrency(cleanValue, currency);
    } else {
      // ✅ FINAL → WITH decimals
      el.textContent = formatNumberWithCurrency(numTarget, currency);
    }

    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }

  requestAnimationFrame(step);
}

function animateStats() {
  const els = document.querySelectorAll('.stat-value');

  els.forEach((el, i) => {
    const target = parseFloat(el.dataset.rawValue || '0');
    const currency = el.dataset.currency || '';

    // ✅ start immediately (no delay glitch)
    requestAnimationFrame(() => {
      animateCounter(el, target, currency, 900);
    });
  });
}

/* ══════════════════════════════════════════
   GRAPH ANIMATION
══════════════════════════════════════════ */
let _graphAnimFrame = null;

function animateGraph() {
  if (_graphAnimFrame) cancelAnimationFrame(_graphAnimFrame);
  const duration = 800;
  const startTime = performance.now();

  function tick(now) {
    const elapsed  = now - startTime;
    const t        = Math.min(elapsed / duration, 1);
    const progress = 1 - Math.pow(1 - t, 3); // ease-out cubic
    renderGraph(progress);
    if (t < 1) _graphAnimFrame = requestAnimationFrame(tick);
    else _graphAnimFrame = null;
  }
  _graphAnimFrame = requestAnimationFrame(tick);
}

/* ══════════════════════════════════════════
   THEME TOGGLE
══════════════════════════════════════════ */
function toggleTheme() {
  const isLight = document.body.classList.toggle('light-mode');
  localStorage.setItem('ct_theme', isLight ? 'light' : 'dark');
  updateThemeIcons(isLight);
  // Re-render graph with correct label colour
  requestAnimationFrame(() => renderGraph());
}

function updateThemeIcons(isLight) {
  const icon    = document.getElementById('theme-icon');
  const toggle  = document.getElementById('theme-toggle');
  if (icon)   icon.className   = isLight ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
  if (toggle) toggle.checked   = isLight;
}

function loadThemePreference() {
  const saved = localStorage.getItem('ct_theme');
  if (saved === 'light') {
    document.body.classList.add('light-mode');
    updateThemeIcons(true);
  }
}

/* ══════════════════════════════════════════
   INIT
══════════════════════════════════════════ */
function init() {
  loadFromStorage();
  loadThemePreference();
  checkOnboarding();
  initGraphEvents();
  loadTimerState();
  updateTimerUI();
  loadTargetConfig();

// FIX: Wire up type→currency visibility with correct initial state
  const typeSelect  = document.getElementById('field-modal-type');
  const currencyBox = document.getElementById('currency-options');

  if (typeSelect && currencyBox) {
    typeSelect.addEventListener('change', () => {
      currencyBox.style.display = typeSelect.value === 'number' ? 'block' : 'none';
      if (typeSelect.value !== 'number') {
        document.getElementById('field-currency').value = '';
      }
    });
    // Set correct initial state (modal starts hidden, but set for when it opens)
    currencyBox.style.display = typeSelect.value === 'number' ? 'block' : 'none';
  }
}

init();

// ✅ RESIZE HANDLER (correct place)
let resizeDebounce;
window.addEventListener('resize', () => {
  clearTimeout(resizeDebounce);
  resizeDebounce = setTimeout(() => {
    renderGraph();
    const activeTab = TABS_ORDER[currentTabIndex] || 'dashboard';
    updateSliderPill(activeTab);
  }, 150);
});

/* ══════════════════════════════════════════
   EXPOSE FUNCTIONS TO GLOBAL SCOPE
   (required for inline onclick handlers in HTML)
══════════════════════════════════════════ */
window.obGetStarted       = obGetStarted;
window.obAddFieldRow      = obAddFieldRow;
window.obBack             = obBack;
window.getObFields =  ()  => obFields;
window.obRemoveField      = obRemoveField;
window.timerStart         = timerStart;
window.timerPause         = timerPause;
window.timerReset         = timerReset;
window.timerAddToForm     = timerAddToForm;
window.saveEntry          = saveEntry;
window.cancelEdit         = cancelEdit;
window.showTab            = showTab;
window.toggleTheme        = toggleTheme;
window.openAddFieldModal  = openAddFieldModal;
window.confirmClearAll    = confirmClearAll;
window.ctxEditField       = ctxEditField;
window.ctxDeleteField     = ctxDeleteField;
window.closeFieldModal    = closeFieldModal;
window.saveFieldModal     = saveFieldModal;
window.closeModal         = closeModal;
window.graphResetView     = graphResetView;
window.editEntry          = editEntry;
window.deleteEntry        = deleteEntry;

function aiObStart() {
  document.getElementById('ob-phase1').style.display = 'none';
  document.getElementById('ob-ai-step1').style.display = 'block';
}

function aiObBackToPhase1() {
  document.getElementById('ob-ai-step1').style.display = 'none';
  document.getElementById('ob-phase1').style.display = 'block';
}

function aiObSelectType(type) {
  window.aiType = type;

  document.getElementById('ob-ai-step1').style.display = 'none';
  document.getElementById('ob-ai-step2').style.display = 'block';
}

function aiObBackToStep1() {
  document.getElementById('ob-ai-step2').style.display = 'none';
  document.getElementById('ob-ai-step1').style.display = 'block';
}

function aiObFinish() {
  let fields = [];

  if (window.aiType === 'student') {
    fields = [
      { id: uid(), name: 'Study Hours', type: 'number', currency: null },
      { id: uid(), name: 'Subject', type: 'text', currency: null }
    ];
  }

  if (window.aiType === 'freelancer') {
    fields = [
      { id: uid(), name: 'Hours', type: 'number', currency: null },
      { id: uid(), name: 'Earnings', type: 'number', currency: '₹' }
    ];
  }

  if (window.aiType === 'business') {
    fields = [
      { id: uid(), name: 'Revenue', type: 'number', currency: '₹' },
      { id: uid(), name: 'Orders', type: 'number', currency: null }
    ];
  }

  trackingFields = fields;

  saveFields();
  loadFromStorage();
  showApp();
}

window.aiObStart = aiObStart;
window.aiObBackToPhase1 = aiObBackToPhase1;
window.aiObSelectType = aiObSelectType;
window.aiObBackToStep1 = aiObBackToStep1;
window.aiObFinish = aiObFinish;