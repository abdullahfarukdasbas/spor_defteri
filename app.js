'use strict';
// GROUPS, DEFAULT_EXERCISES ve TYPES exercises.js dosyasından gelir.

// ---------- Yardımcılar ----------
const KEY = 'spor-defteri-v2';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const now = () => new Date().toISOString();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => {
  if (v === '' || v == null) return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const toInput = n => (n == null ? '' : String(n).replace('.', ','));
const fmtNum = n => (n == null ? '–' : (Math.round(n * 100) / 100).toLocaleString('tr-TR'));
const fmtSec = s => {
  if (s == null) return '–';
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};
const fmtDate = iso => new Date(iso).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = iso => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
const fmtTime = iso => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const lower = s => s.toLocaleLowerCase('tr');
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const DOTS = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>';
const RIR_OPTS = [['', 'RIR'], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5+']];

// ---------- Veri ----------
// Silinen kayıtlar "deleted: true" ile işaretlenir; her kayıtta updatedAt tutulur.
// Bu, ileride telefondan bilgisayara aktarımın silmeleri ve son değişikliği tanıması için.
function freshDb() {
  return { version: 2, exercises: [], workouts: [], activeWorkoutId: null };
}
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* bozuk: sıfırdan */ }
  if (!d || d.version !== 2) d = freshDb();
  mergeLibrary(d);
  return d;
}
// Kütüphaneye yeni eklenen hareketleri mevcut veriye kat (kullanıcının eklediklerine dokunmadan).
// Kütüphane hareketlerinin kimliği adından türetilir; böylece her cihazda aynı olur, bulutta çift kayıt oluşmaz.
const LIB_TIME = '2026-01-01T00:00:00.000Z';
const libId = name => 'lib-' + lower(name).replace(/[^a-z0-9çğıöşü]+/g, '-').replace(/^-|-$/g, '');
function mergeLibrary(d) {
  const haveIds = new Set(d.exercises.map(e => e.id));
  const haveNames = new Set(d.exercises.map(e => lower(e.name)));
  for (const x of DEFAULT_EXERCISES) {
    const id = libId(x.name);
    if (!haveIds.has(id) && !haveNames.has(lower(x.name))) d.exercises.push({ id, ...x, updatedAt: LIB_TIME });
  }
}
let db = load();
// quiet: eşitlemenin kendi kaydı; yeni bir eşitleme tetiklemez.
function save(quiet) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { alert('Kayıt yapılamadı: ' + e.message); }
  if (!quiet && typeof scheduleSync === 'function') scheduleSync();
}

const workouts = () => db.workouts.filter(w => !w.deleted);
const getWorkout = id => db.workouts.find(w => w.id === id && !w.deleted);
const getExercise = id => db.exercises.find(e => e.id === id);
const liveExercises = () => db.exercises.filter(e => !e.deleted);
const activeWorkout = () => (db.activeWorkoutId ? getWorkout(db.activeWorkoutId) : null);
const byNewest = (a, b) => b.startedAt.localeCompare(a.startedAt);
const touch = w => { w.updatedAt = now(); };
const typeOf = ex => TYPES[(ex && ex.type) || 'w'];
const doneSets = en => en.sets.filter(s => s.done);

function workoutStats(w) {
  let sets = 0, vol = 0;
  for (const en of w.entries) {
    const w8 = (getExercise(en.exerciseId) || {}).type === 'w' || !(getExercise(en.exerciseId) || {}).type;
    for (const s of doneSets(en)) { sets++; if (w8) vol += (s.weight || 0) * (s.reps || 0); }
  }
  return { sets, vol, exercises: w.entries.filter(en => doneSets(en).length).length };
}
function previousSets(exerciseId, w) {
  const list = workouts().filter(x => x.id !== w.id && x.startedAt < w.startedAt).sort(byNewest);
  for (const x of list) {
    const en = x.entries.find(e => e.exerciseId === exerciseId && doneSets(e).length);
    if (en) return { workout: x, entry: en, sets: doneSets(en) };
  }
  return null;
}
function fmtSet(ex, s) {
  const t = (ex && ex.type) || 'w';
  if (t === 'c') return [s.min != null ? fmtNum(s.min) + ' dk' : '', s.dist != null ? fmtNum(s.dist) + ' km' : ''].filter(Boolean).join(' · ') || '–';
  if (t === 't') return (s.weight ? `+${fmtNum(s.weight)} kg × ` : '') + (s.dur != null ? s.dur + ' sn' : '–');
  return `${fmtNum(s.weight)} × ${s.reps ?? '–'}` + (s.rir != null ? ` @${s.rir === 5 ? '5+' : s.rir}` : '');
}
// Boş hücre için önerilen değer: aynı hareketin bir önceki seti, yoksa geçen antrenmandaki aynı sıradaki set.
function suggestion(en, i, prev, f) {
  for (let k = i - 1; k >= 0; k--) if (en.sets[k][f] != null) return en.sets[k][f];
  const p = prev && (prev.sets[i] || prev.sets[prev.sets.length - 1]);
  return p ? p[f] ?? null : null;
}

// ---------- Ekran durumu ----------
const ui = { tab: 'today', workoutId: null, libGroup: 'Tümü', libQuery: '' };
const $view = document.getElementById('view');
const $title = document.getElementById('title');
const $topRight = document.getElementById('topRight');
const dlg = document.getElementById('dlg');
const shownWorkout = () => (ui.tab === 'today' ? activeWorkout() : getWorkout(ui.workoutId));

function render() {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  $topRight.textContent = '';
  if (ui.tab === 'today') renderToday();
  else if (ui.tab === 'history') (ui.workoutId ? renderWorkoutDetail() : renderHistory());
  else if (ui.tab === 'exercises') renderLibrary();
  else renderSettings();
  autosizeNotes();
  tick();
}

// Not alanı yazdıkça uzasın.
function autosizeNotes() {
  document.querySelectorAll('.wnote').forEach(el => {
    if (!el.scrollHeight) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  });
}
// Ekranı yeniden çizmeden (imleç kaybolmasın) üstteki set / hacim özetini güncelle.
function updateSummary(w) {
  const st = workoutStats(w);
  const sets = document.getElementById('sumSets'), vol = document.getElementById('sumVol');
  if (sets) sets.textContent = st.sets;
  if (vol) vol.textContent = fmtNum(st.vol);
}

// ---------- Antrenman ----------
function renderToday() {
  const w = activeWorkout();
  if (!w) {
    $title.textContent = 'Antrenman';
    const recent = workouts().sort(byNewest).slice(0, 3);
    $view.innerHTML = `<section class="hero">
        <p>Hazır olduğunda başlat. Setleri yaptıkça işaretlersin; antrenman süresini uygulama tutar, dinlenmeyi sen yazarsın.</p>
        <button class="btn primary lg block" data-act="start">Antrenmana başla</button>
      </section>
      ${recent.length ? '<h3 class="section">Son antrenmanlar</h3>' + recent.map(histCard).join('') : ''}`;
    return;
  }
  $title.textContent = new Date(w.startedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  $view.innerHTML = workoutBody(w, true)
    + `<button class="btn primary lg block" data-act="finish">Antrenmanı bitir</button>`
    + `<button class="btn link" data-act="discard" style="align-self:center;color:var(--muted)">Antrenmanı iptal et</button>`;
}

function workoutBody(w, live) {
  const st = workoutStats(w);
  return `<div class="summary">
      <div><b id="elapsed">${live ? '0:00' : (w.durationSec != null ? fmtSec(w.durationSec) : '–')}</b><span>Süre</span></div>
      <div><b id="sumSets">${st.sets}</b><span>Set</span></div>
      <div><b id="sumVol">${fmtNum(st.vol)}</b><span>kg hacim</span></div>
    </div>
    ${w.entries.map(en => entryCard(w, en)).join('')}
    <button class="btn ghost lg block" data-act="add-entry">+ Hareket ekle</button>
    <textarea class="wnote" data-field="note" rows="1" placeholder="Antrenman notu (isteğe bağlı)">${esc(w.note)}</textarea>`;
}

function entryCard(w, en) {
  const ex = getExercise(en.exerciseId) || { name: 'Bilinmeyen hareket', type: 'w' };
  const T = typeOf(ex);
  const prev = previousSets(en.exerciseId, w);
  const cls = T.rir ? 'srow' : 'srow nor';
  const head = `<div class="${cls} head"><span>Set</span><span>Önceki</span>${T.cols.map(c => `<span>${c[1]}</span>`).join('')}${T.rir ? '<span>RIR</span>' : ''}<span></span></div>`;
  const rows = en.sets.map((s, i) => {
    const ids = `data-entry="${en.id}" data-set="${s.id}"`;
    const p = prev && prev.sets[i];
    const cells = T.cols.map(([f, label, mode]) => {
      const sug = suggestion(en, i, prev, f);
      return `<input class="cell" inputmode="${mode}" data-sf="${f}" ${ids} value="${esc(toInput(s[f]))}" placeholder="${esc(toInput(sug))}" aria-label="${label}">`;
    }).join('');
    const rir = T.rir ? `<select class="cell" data-sf="rir" ${ids} aria-label="Tükenişe kalan tekrar">${RIR_OPTS.map(([v, l]) =>
      `<option value="${v}" ${String(s.rir ?? '') === String(v) ? 'selected' : ''}>${v === '' ? '–' : l}</option>`).join('')}</select>` : '';
    const meta = s.note ? esc(s.note) : '';
    return `<div class="${cls}${s.done ? ' done' : ''}">
        <button class="setno" data-act="set-menu" ${ids} aria-label="${i + 1}. set seçenekleri">${i + 1}</button>
        <span class="prevv">${p ? esc(fmtSet(ex, p)) : '–'}</span>
        ${cells}${rir}
        <button class="check" data-act="toggle-set" ${ids} aria-label="Seti tamamla">${CHECK}</button>
      </div>${meta ? `<div class="smeta">${meta}</div>` : ''}`;
  }).join('');
  return `<section class="card">
    <div class="ex-head">
      <div><h2>${esc(ex.name)}</h2>${prev ? `<span class="sub">Son: ${esc(fmtShort(prev.workout.startedAt))}</span>` : ''}</div>
      <button class="icon-btn" data-act="entry-menu" data-entry="${en.id}" aria-label="Hareket seçenekleri">${DOTS}</button>
    </div>
    <div class="sets">${head}${rows}</div>
    <div class="ex-foot">
      <button class="btn add-set" data-act="add-set" data-entry="${en.id}">+ Set ekle</button>
      <label class="rest-in">Dinlenme
        <input class="cell" inputmode="decimal" data-ef="rest" data-entry="${en.id}" value="${esc(toInput(en.rest))}"
          placeholder="${esc(toInput(prev && prev.entry.rest))}" aria-label="Dinlenme (dakika)"> dk</label>
    </div>
  </section>`;
}

// Kronometre: antrenman başladığından beri geçen süre (dinlenme elle girilir, otomatik tutulmaz)
function tick() {
  const w = activeWorkout();
  const elapsed = document.getElementById('elapsed');
  if (w && ui.tab === 'today' && elapsed) elapsed.textContent = fmtSec((Date.now() - Date.parse(w.startedAt)) / 1000);
}
setInterval(tick, 1000);

function findSet(t) {
  const w = shownWorkout();
  const en = w && w.entries.find(e => e.id === t.dataset.entry);
  const s = en && en.sets.find(x => x.id === t.dataset.set);
  return { w, en, s, ex: en && getExercise(en.exerciseId) };
}
function newSet() { return { id: uid(), weight: null, reps: null, rir: null, dur: null, min: null, dist: null, note: '', done: false, at: null }; }

function toggleSet(t) {
  const { w, en, s, ex } = findSet(t);
  if (!s) return;
  if (s.done) { s.done = false; }
  else {
    const T = typeOf(ex);
    const prev = previousSets(en.exerciseId, w);
    const i = en.sets.indexOf(s);
    for (const [f] of T.cols) if (s[f] == null) s[f] = suggestion(en, i, prev, f);
    if (T.cols.every(([f]) => s[f] == null)) { alert('Önce değerleri gir.'); return; }
    s.done = true; s.at = now();
  }
  touch(w); save(); render();
}

function addEntry(exerciseId) {
  const w = shownWorkout();
  if (!w) return;
  const prev = previousSets(exerciseId, w);
  const n = prev ? prev.sets.length : 1;
  w.entries.push({ id: uid(), exerciseId, rest: null, sets: Array.from({ length: n }, newSet) });
  touch(w); save(); dlg.close(); render();
  requestAnimationFrame(() => { const cards = $view.querySelectorAll('section.card'); cards[cards.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
}

// ---------- Menüler ----------
function sheet(html, full) {
  dlg.className = full ? 'full' : '';
  dlg.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`;
  dlg.showModal();
}
function openSetMenu(t) {
  const { en, s } = findSet(t);
  if (!s) return;
  sheet(`<div class="sheet-head"><h2>${en.sets.indexOf(s) + 1}. set</h2></div>
    <form id="noteForm" class="menu">
      <label class="field">Not<input name="note" value="${esc(s.note)}" placeholder="örn. form bozuldu, yardımla son tekrar"></label>
      <div class="actions">
        <button type="button" class="btn danger" data-act="del-set" data-entry="${en.id}" data-set="${s.id}">Seti sil</button>
        <button type="submit" class="btn primary">Kaydet</button>
      </div>
    </form>`);
  dlg.querySelector('#noteForm').addEventListener('submit', e => {
    e.preventDefault();
    const { w } = findSet(t);
    s.note = e.target.elements.note.value.trim();
    touch(w); save(); dlg.close(); render();
  });
}
function openEntryMenu(entryId) {
  const w = shownWorkout();
  const en = w && w.entries.find(e => e.id === entryId);
  if (!en) return;
  const i = w.entries.indexOf(en);
  sheet(`<div class="sheet-head"><h2>${esc((getExercise(en.exerciseId) || {}).name || '')}</h2></div>
    <div class="menu">
      ${i > 0 ? `<button class="btn" data-act="move-entry" data-entry="${en.id}" data-d="-1">Yukarı taşı</button>` : ''}
      ${i < w.entries.length - 1 ? `<button class="btn" data-act="move-entry" data-entry="${en.id}" data-d="1">Aşağı taşı</button>` : ''}
      <button class="btn danger" data-act="del-entry" data-entry="${en.id}">Hareketi antrenmandan çıkar</button>
    </div>`);
}

// ---------- Hareket listesi (seçici ve kütüphane ortak) ----------
function exerciseStats() {
  const st = {};
  for (const w of workouts()) for (const en of w.entries) {
    const ds = doneSets(en);
    if (!ds.length) continue;
    const s = st[en.exerciseId] || (st[en.exerciseId] = { times: 0, best: null, last: null });
    s.times++;
    if (!s.last || w.startedAt > s.last) s.last = w.startedAt;
    for (const x of ds) if (x.weight != null && (s.best == null || x.weight > s.best)) s.best = x.weight;
  }
  return st;
}
function filteredExercises() {
  const q = lower(ui.libQuery.trim());
  return liveExercises()
    .filter(e => (ui.libGroup === 'Tümü' || e.group === ui.libGroup) && (!q || lower(e.name).includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}
function chipsHtml() {
  return `<div class="chips">${['Tümü', ...GROUPS.filter(g => g !== 'Diğer' || liveExercises().some(e => e.group === 'Diğer'))].map(g =>
    `<button type="button" class="chip ${ui.libGroup === g ? 'on' : ''}" data-act="lib-group" data-g="${g}">${g}</button>`).join('')}</div>`;
}
function listHtml(act) {
  const st = exerciseStats();
  const list = filteredExercises();
  if (!list.length) return '<p class="muted small" style="padding:12px 4px">Eşleşen hareket yok. Aşağıdan yenisini oluşturabilirsin.</p>';
  // Seçicide son yapılanlar üstte
  if (act === 'pick-ex') list.sort((a, b) => ((st[b.id] || {}).last || '').localeCompare((st[a.id] || {}).last || ''));
  return list.map(e => {
    const s = st[e.id];
    const info = s ? `${s.times} kez${s.best != null && (e.type || 'w') !== 'c' ? ` · en çok ${fmtNum(s.best)} kg` : ''}` : '';
    return `<button type="button" class="exitem" data-act="${act}" data-ex="${e.id}">
      <span><span class="nm">${esc(e.name)}</span><br><span class="gr">${esc(e.group)}${(e.type || 'w') !== 'w' ? ' · ' + TYPES[e.type].label : ''}</span></span>
      <span class="st">${info}</span></button>`;
  }).join('');
}
function openPicker() {
  ui.libQuery = '';
  sheet(`<div class="sheet-head"><h2>Hareket ekle</h2><button class="icon-btn" data-act="close" aria-label="Kapat">✕</button></div>
    <input type="search" id="libSearch" placeholder="Hareket ara…" autocomplete="off">
    ${chipsHtml()}
    <div class="exlist" id="libList">${listHtml('pick-ex')}</div>
    <button class="btn ghost block" data-act="new-ex" data-pick="1">+ Yeni hareket oluştur</button>`, true);
  dlg.querySelector('#libSearch').addEventListener('input', e => { ui.libQuery = e.target.value; refreshList('pick-ex'); });
}
function refreshList(act) {
  const box = document.getElementById('libList');
  if (box) box.innerHTML = listHtml(act);
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.g === ui.libGroup));
}
function renderLibrary() {
  $title.textContent = 'Hareketler';
  $topRight.textContent = liveExercises().length + ' hareket';
  $view.innerHTML = `<div class="lib">
    <input type="search" id="libSearch2" placeholder="Hareket ara…" value="${esc(ui.libQuery)}" autocomplete="off">
    ${chipsHtml()}
    <button class="btn ghost block" data-act="new-ex">+ Yeni hareket oluştur</button>
    <div class="exlist" id="libList">${listHtml('edit-ex')}</div></div>`;
  document.getElementById('libSearch2').addEventListener('input', e => { ui.libQuery = e.target.value; refreshList('edit-ex'); });
}
function openExerciseForm(id, pickAfter) {
  const ex = id ? getExercise(id) : { name: ui.libQuery.trim(), group: ui.libGroup !== 'Tümü' ? ui.libGroup : 'Göğüs', type: 'w' };
  const type = ex.type || 'w';
  sheet(`<div class="sheet-head"><h2>${id ? 'Hareketi düzenle' : 'Yeni hareket'}</h2></div>
    <form id="exForm" class="menu" style="gap:14px">
      <label class="field">Ad<input name="name" value="${esc(ex.name)}" required></label>
      <label class="field">Kas grubu<select name="group">${GROUPS.map(g => `<option ${g === ex.group ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <div class="field"><span class="small muted" style="font-weight:600">Kayıt türü</span><div class="segment">
        ${Object.entries(TYPES).map(([k, T]) => `<label><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''}><span>${T.label}</span></label>`).join('')}
      </div></div>
      <div class="actions">
        ${id ? `<button type="button" class="btn danger" data-act="del-ex" data-ex="${id}">Sil</button>` : '<button type="button" class="btn" data-act="close">Vazgeç</button>'}
        <button type="submit" class="btn primary">Kaydet</button>
      </div>
    </form>`);
  dlg.querySelector('#exForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements;
    const name = f.name.value.trim();
    if (!name) return;
    const clash = liveExercises().find(x => lower(x.name) === lower(name) && x.id !== id);
    if (clash) { alert('Bu adla bir hareket zaten var.'); return; }
    let target = id && getExercise(id);
    if (target) Object.assign(target, { name, group: f.group.value, type: f.type.value, updatedAt: now() });
    else { target = { id: uid(), name, group: f.group.value, type: f.type.value, custom: true, updatedAt: now() }; db.exercises.push(target); }
    save();
    if (pickAfter) addEntry(target.id);
    else { dlg.close(); render(); }
  });
}

// ---------- Geçmiş ----------
function histCard(w) {
  const st = workoutStats(w);
  const lines = w.entries.filter(en => doneSets(en).length).map(en => {
    const ex = getExercise(en.exerciseId);
    const ds = doneSets(en);
    const best = (ex && (ex.type || 'w') === 'w') ? ds.reduce((a, b) => ((b.weight || 0) > (a.weight || 0) ? b : a)) : null;
    return `<span>${ds.length} × ${esc(ex ? ex.name : '?')}${best && best.weight ? ` <span class="faint">· ${fmtNum(best.weight)} kg</span>` : ''}</span>`;
  });
  const dur = w.durationSec != null ? fmtSec(w.durationSec) : null;
  return `<button class="card hist" data-act="open-workout" data-wid="${w.id}">
    <div class="row"><h2>${esc(fmtDate(w.startedAt))}</h2><span class="muted small">${esc(fmtTime(w.startedAt))}</span></div>
    <div class="chips-line">${dur ? `<span><b>${dur}</b> süre</span>` : ''}<span><b>${st.sets}</b> set</span><span><b>${fmtNum(st.vol)}</b> kg</span></div>
    <div class="lines">${lines.slice(0, 6).join('') || 'Hareket yok'}${lines.length > 6 ? `<span class="faint">+${lines.length - 6} hareket daha</span>` : ''}</div>
  </button>`;
}
function renderHistory() {
  $title.textContent = 'Geçmiş';
  // Bitmemiş (finishedAt boş) antrenmanlar yalnızca "Antrenman" sekmesinde, o cihazda aktifse görünür.
  const list = workouts().filter(w => w.id !== db.activeWorkoutId && w.finishedAt).sort(byNewest);
  $topRight.textContent = list.length ? list.length + ' antrenman' : '';
  $view.innerHTML = list.length ? list.map(histCard).join('') : '<section class="hero"><p>Henüz bitmiş antrenman yok.</p></section>';
}
function renderWorkoutDetail() {
  const w = getWorkout(ui.workoutId);
  if (!w) { ui.workoutId = null; renderHistory(); return; }
  $title.textContent = new Date(w.startedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  $view.innerHTML = `<button class="btn link" data-act="back">‹ Geçmiş</button>` + workoutBody(w, false)
    + `<button class="btn danger block" data-act="delete-workout">Antrenmanı sil</button>`;
}

// ---------- Ayarlar ----------
function renderSettings() {
  $title.textContent = 'Ayarlar';
  const ws = workouts();
  const sets = ws.reduce((n, w) => n + workoutStats(w).sets, 0);
  $view.innerHTML = cloudSectionHtml() + `<section class="card menu">
      <h2>Yedek</h2>
      <p class="muted small">Bu cihazda ${ws.length} antrenman, ${sets} set kayıtlı.</p>
      <button class="btn" data-act="export">Yedeği indir (JSON)</button>
      <button class="btn" data-act="import">Yedekten geri yükle</button>
      <p class="faint small" id="persist"></p>
    </section>`;
  if (navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then(p => {
      const el = document.getElementById('persist');
      if (el) el.textContent = p ? 'Tarayıcı bu verileri kalıcı olarak saklıyor.' : 'Uygulamayı ana ekrana eklersen tarayıcı verileri kendiliğinden silmez.';
    });
  }
}
function exportData() {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `spor-defteri-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
document.getElementById('importFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!d || d.version !== 2 || !Array.isArray(d.workouts) || !Array.isArray(d.exercises)) throw new Error('Bu dosya Spor Defteri yedeği değil.');
    if (!confirm('Bu cihazdaki tüm kayıtlar yedektekilerle değiştirilecek. Devam edilsin mi?')) return;
    // Yedekteki eski eşitleme izleri geçersiz: sıfırla ki kayıtlar bulutla yeniden karşılaştırılsın.
    d.synced = {}; delete d.pulled;
    mergeLibrary(d); db = d; save(); render();
    alert('Yedek geri yüklendi.');
  } catch (err) { alert('Geri yükleme başarısız: ' + err.message); }
});

// ---------- Olaylar ----------
document.addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { ui.tab = tab.dataset.tab; ui.workoutId = null; ui.libQuery = ''; render(); window.scrollTo(0, 0); return; }
  const t = e.target.closest('[data-act]');
  if (!t) { if (e.target === dlg) dlg.close(); return; }
  const w = shownWorkout();
  switch (t.dataset.act) {
    case 'start': {
      const nw = { id: uid(), startedAt: now(), finishedAt: null, note: '', entries: [], updatedAt: now() };
      db.workouts.push(nw); db.activeWorkoutId = nw.id;
      save(); render(); openPicker(); break;
    }
    case 'finish': {
      if (!w) break;
      const open = w.entries.reduce((n, en) => n + en.sets.filter(s => !s.done).length, 0);
      if (!confirm(open ? `İşaretlenmemiş ${open} set silinecek. Antrenman bitirilsin mi?` : 'Antrenman bitirilsin mi?')) break;
      for (const en of w.entries) en.sets = en.sets.filter(s => s.done);
      w.entries = w.entries.filter(en => en.sets.length);
      if (!w.entries.length) w.deleted = true;
      w.finishedAt = now();
      w.durationSec = Math.round((Date.parse(w.finishedAt) - Date.parse(w.startedAt)) / 1000);
      touch(w);
      db.activeWorkoutId = null;
      save();
      if (!w.deleted) { ui.tab = 'history'; ui.workoutId = w.id; }
      render(); window.scrollTo(0, 0); break;
    }
    case 'discard': {
      if (!w || !confirm('Bu antrenman ve içindeki tüm setler silinsin mi?')) break;
      w.deleted = true; touch(w); db.activeWorkoutId = null;
      save(); render(); break;
    }
    case 'add-entry': openPicker(); break;
    case 'pick-ex': addEntry(t.dataset.ex); break;
    case 'lib-group': ui.libGroup = t.dataset.g; refreshList(ui.tab === 'exercises' && !dlg.open ? 'edit-ex' : 'pick-ex'); break;
    case 'new-ex': openExerciseForm(null, !!t.dataset.pick); break;
    case 'edit-ex': openExerciseForm(t.dataset.ex, false); break;
    case 'del-ex': {
      const ex = getExercise(t.dataset.ex);
      if (!ex || !confirm(`"${ex.name}" listeden kaldırılsın mı? Eski kayıtlar korunur.`)) break;
      ex.deleted = true; ex.updatedAt = now();
      save(); dlg.close(); render(); break;
    }
    case 'add-set': {
      const en = w && w.entries.find(x => x.id === t.dataset.entry);
      if (!en) break;
      const s = newSet();
      if (w.id !== db.activeWorkoutId) { s.done = true; s.at = now(); }
      en.sets.push(s); touch(w); save(); render(); break;
    }
    case 'toggle-set': toggleSet(t); break;
    case 'set-menu': openSetMenu(t); break;
    case 'del-set': {
      const { en, s } = findSet(t);
      if (!s) break;
      en.sets = en.sets.filter(x => x !== s);
      touch(w); save(); dlg.close(); render(); break;
    }
    case 'entry-menu': openEntryMenu(t.dataset.entry); break;
    case 'move-entry': {
      const i = w.entries.findIndex(x => x.id === t.dataset.entry), j = i + Number(t.dataset.d);
      [w.entries[i], w.entries[j]] = [w.entries[j], w.entries[i]];
      touch(w); save(); dlg.close(); render(); break;
    }
    case 'del-entry': {
      const en = w && w.entries.find(x => x.id === t.dataset.entry);
      if (!en) break;
      if (doneSets(en).length && !confirm('Bu hareket ve setleri silinsin mi?')) break;
      w.entries = w.entries.filter(x => x !== en);
      touch(w); save(); dlg.close(); render(); break;
    }
    case 'close': dlg.close(); break;
    case 'open-workout': ui.tab = 'history'; ui.workoutId = t.dataset.wid; render(); window.scrollTo(0, 0); break;
    case 'back': ui.workoutId = null; render(); break;
    case 'delete-workout': {
      if (!w || !confirm('Bu antrenman silinsin mi?')) break;
      w.deleted = true; touch(w); ui.workoutId = null;
      save(); render(); break;
    }
    case 'export': exportData(); break;
    case 'import': document.getElementById('importFile').click(); break;
  }
});

// Hücrelere yazılanlar anında kaydedilir (yeniden çizmeden, imleç kaybolmasın).
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.sf) {
    const { w, s } = findSet(t);
    if (!s) return;
    s[t.dataset.sf] = num(t.value);
    touch(w); save();
    updateSummary(w);
  } else if (t.dataset.ef) {
    const w = shownWorkout();
    const en = w && w.entries.find(x => x.id === t.dataset.entry);
    if (!en) return;
    en[t.dataset.ef] = num(t.value);
    touch(w); save();
  } else if (t.dataset.field) {
    const w = shownWorkout();
    if (!w) return;
    w[t.dataset.field] = t.value;
    touch(w); save();
    if (t.classList.contains('wnote')) autosizeNotes();
  }
});

window.addEventListener('storage', e => { if (e.key === KEY) { db = load(); render(); } });

// ---------- Başlat ----------
// index.html'de app.js'ten sonra sync.js yüklenir (cloudSectionHtml, scheduleSync orada tanımlı).
// Başlangıç, bütün betikler çalıştıktan sonra yapılır.
function start() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  save();
  render();
}
window.addEventListener('DOMContentLoaded', start);
