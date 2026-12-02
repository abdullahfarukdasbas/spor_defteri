'use strict';
// Bulut eşitleme (Supabase). Kayıtlar önce telefonda saklanır; internet varken arka planda gönderilir.
// Ayarlar config.js'te. Kütüphane kullanılmaz, Supabase'in REST adresleriyle doğrudan konuşulur.

const AUTH_KEY = 'spor-defteri-auth';
const LAST_KEY = 'spor-defteri-lastsync';
const cloudReady = () => !!(CLOUD.url && CLOUD.key);
let auth = null;
try { auth = JSON.parse(localStorage.getItem(AUTH_KEY)); } catch (e) { auth = null; }
const sync = { busy: false, rerun: false, error: null, last: localStorage.getItem(LAST_KEY), timer: null };

function saveAuth(a) {
  auth = a;
  if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a)); else localStorage.removeItem(AUTH_KEY);
}
function sessionFrom(r, email) {
  return { access: r.access_token, refresh: r.refresh_token, exp: Date.now() + ((r.expires_in || 3600) - 120) * 1000, email: (r.user && r.user.email) || email };
}
function trErr(m) {
  const map = {
    'Invalid login credentials': 'E-posta ya da şifre yanlış.',
    'User already registered': 'Bu e-postayla hesap zaten var. "Giriş yap"a bas.',
    'Signups not allowed for this instance': 'Yeni hesap açma kapalı.',
    'Failed to fetch': 'Sunucuya ulaşılamadı.',
    'Load failed': 'Sunucuya ulaşılamadı.',
  };
  return map[m] || m;
}

// Süre sınırlı fetch: takılan bir istek eşitlemeyi sonsuza dek kilitlemesin.
async function timedFetch(url, opts = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); }
  catch (e) { if (e.name === 'AbortError') throw new Error('Sunucu yanıt vermedi, sonra tekrar denenecek.'); throw e; }
  finally { clearTimeout(t); }
}
async function authCall(path, body) {
  const res = await timedFetch(`${CLOUD.url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: CLOUD.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.msg || j.error_description || j.message || 'Hata ' + res.status); e.status = res.status; throw e; }
  return j;
}
async function accessToken() {
  if (!auth) throw new Error('Giriş yapılmadı.');
  if (Date.now() > auth.exp) {
    try {
      saveAuth(sessionFrom(await authCall('token?grant_type=refresh_token', { refresh_token: auth.refresh }), auth.email));
    } catch (e) {
      if (e.status === 400 || e.status === 401) { saveAuth(null); throw new Error('Oturum sona erdi, tekrar giriş yap.'); }
      throw e;
    }
  }
  return auth.access;
}
async function rest(path, opts = {}) {
  const res = await timedFetch(`${CLOUD.url}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: CLOUD.key, Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await res.text();
  if (!res.ok) {
    let m = 'Sunucu hatası ' + res.status;
    try { m = JSON.parse(text).message || m; } catch (e) { /* düz metin */ }
    throw new Error(m);
  }
  return text ? JSON.parse(text) : null;
}

// Gönderilmemiş kayıtlar: son gönderilen sürümü (updatedAt) şimdikinden farklı olanlar.
function pending() {
  const s = db.synced || (db.synced = {});
  return {
    w: db.workouts.filter(x => s['w:' + x.id] !== x.updatedAt),
    e: db.exercises.filter(x => s['e:' + x.id] !== x.updatedAt),
  };
}
const pendingCount = () => { const p = pending(); return p.w.length + p.e.length; };
const TABLES = [['exercises', 'exercises', 'e:'], ['workouts', 'workouts', 'w:']];

async function push() {
  const p = pending();
  for (const [table, , pre] of TABLES) {
    const list = pre === 'w:' ? p.w : p.e;
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100);
      const snap = chunk.map(x => [x.id, x.updatedAt]);
      const body = JSON.stringify(chunk.map(x => ({ id: x.id, data: x, deleted: !!x.deleted, updated_at: x.updatedAt })));
      await rest(`${table}?on_conflict=id`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body });
      for (const [id, u] of snap) db.synced[pre + id] = u;
    }
  }
}

// Buluttaki yeni kayıtları al. Zaman imleci YOK: imleç, çevrimdışı kalmış bir cihazın geçmiş saatli
// kayıtlarını ve aynı milisaniyeli kayıtları atlıyordu. Bunun yerine önce bütün kayıtların yalnızca
// id + updated_at'ı (çok küçük) listelenir; yerelden yeni olanların içeriği ayrıca çekilir.
// Çakışmada son değişiklik kazanır (last-write-wins): buluttaki daha yeniyse yerel ezilir,
// yerel daha yeniyse push() buluta yazar.
async function pull() {
  let changed = false;
  for (const [table, key, pre] of TABLES) {
    const list = db[key];
    const local = new Map(list.map(x => [x.id, x]));
    const need = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await rest(`${table}?select=id,updated_at&order=id.asc&limit=1000&offset=${offset}`);
      for (const r of rows) {
        const mine = local.get(r.id);
        const remoteT = Date.parse(r.updated_at);
        const mineT = mine ? (Date.parse(mine.updatedAt) || -Infinity) : -Infinity;
        if (!mine || remoteT > mineT) need.push(r.id);
        else if (remoteT === mineT) db.synced[pre + r.id] = mine.updatedAt; // zaten aynı sürüm
      }
      if (rows.length < 1000) break;
    }
    for (let i = 0; i < need.length; i += 40) {
      const ids = need.slice(i, i + 40).map(encodeURIComponent).join(',');
      const rows = await rest(`${table}?select=id,data&id=in.(${ids})`);
      for (const r of rows) {
        const j = list.findIndex(x => x.id === r.id);
        if (j < 0) list.push(r.data); else list[j] = r.data;
        db.synced[pre + r.id] = r.data.updatedAt;
        changed = true;
      }
    }
  }
  delete db.pulled; // eski sürümün imleci artık kullanılmıyor
  return changed;
}

async function runSync() {
  clearTimeout(sync.timer);
  if (!cloudReady() || !auth) return;
  if (sync.busy) { sync.rerun = true; return; } // eşitleme sürerken gelen değişiklik: bitince bir tur daha
  if (!navigator.onLine) { sync.error = 'İnternet yok; bağlantı gelince gönderilecek.'; updateCloudUi(); return; }
  sync.busy = true; sync.error = null; updateCloudUi();
  try {
    db.synced = db.synced || {};
    const changed = await pull();
    await push();
    sync.last = new Date().toISOString();
    localStorage.setItem(LAST_KEY, sync.last);
    save(true);
    if (changed) safeRender();
  } catch (e) {
    sync.error = trErr(e.message);
    save(true);
  } finally {
    sync.busy = false;
    const again = sync.rerun && !sync.error; // hata varsa art arda denemeyip 60 sn'lik döngüye bırak
    sync.rerun = false;
    updateCloudUi();
    if (again) runSync();
  }
}
function scheduleSync() {
  if (!cloudReady() || !auth) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(runSync, 2500);
}
// Kullanıcı bir kutuya yazarken ekranı yeniden çizme (imleç kaybolmasın).
function safeRender() {
  const a = document.activeElement;
  if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
  render();
}

// ---------- Ayarlar ekranındaki bölüm ----------
function statusText() {
  const n = pendingCount();
  if (sync.busy) return 'Eşitleniyor…';
  if (sync.error) return '⚠ ' + sync.error + (n ? ` (${n} kayıt bekliyor)` : '');
  if (n) return `${n} kayıt gönderilmeyi bekliyor.`;
  return sync.last ? `Her şey gönderildi · son eşitleme ${fmtTime(sync.last)}` : 'Henüz eşitlenmedi.';
}
function updateCloudUi() {
  const el = document.getElementById('syncStatus');
  if (el) el.textContent = statusText();
}
function cloudSectionHtml() {
  const head = '<h2>Bilgisayara aktarım</h2>';
  if (!cloudReady()) return `<section class="card menu">${head}<p class="muted small">Bulut bağlantısı henüz ayarlanmadı.</p></section>`;
  if (!auth) {
    return `<section class="card menu">${head}
      <p class="muted small">Giriş yapınca kayıtların kendiliğinden buluta, oradan bilgisayarına gider. İnternet yokken kaydettiklerin bağlantı gelince gönderilir.</p>
      <form id="authForm" class="menu">
        <input name="email" type="email" autocomplete="username" placeholder="E-posta" required>
        <input name="password" type="password" autocomplete="current-password" placeholder="Şifre (en az 6 karakter)" minlength="6" required>
        <div class="actions">
          <button type="submit" value="login" class="btn primary">Giriş yap</button>
        </div>
        <p class="small" id="authMsg"></p>
      </form></section>`;
  }
  return `<section class="card menu">${head}
    <p class="muted small">${esc(auth.email || '')} hesabına bağlı.</p>
    <p class="small" id="syncStatus">${esc(statusText())}</p>
    <div class="actions">
      <button class="btn" data-cloud="logout">Çıkış yap</button>
      <button class="btn primary" data-cloud="sync">Şimdi eşitle</button>
    </div></section>`;
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'authForm') return;
  e.preventDefault();
  const f = e.target.elements;
  const mode = (e.submitter && e.submitter.value) || 'login';
  const msg = document.getElementById('authMsg');
  msg.style.color = 'var(--muted)';
  msg.textContent = mode === 'signup' ? 'Hesap oluşturuluyor…' : 'Giriş yapılıyor…';
  try {
    const body = { email: f.email.value.trim(), password: f.password.value };
    const r = await authCall(mode === 'signup' ? 'signup' : 'token?grant_type=password', body);
    if (!r.access_token) throw new Error('Hesap oluştu ama e-posta onayı bekleniyor. Supabase\'de "Confirm email" kapalı olmalı.');
    saveAuth(sessionFrom(r, body.email));
    render();
    runSync();
  } catch (err) {
    msg.style.color = 'var(--danger)';
    msg.textContent = trErr(err.message);
  }
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-cloud]');
  if (!t) return;
  if (t.dataset.cloud === 'sync') runSync();
  if (t.dataset.cloud === 'logout') {
    const n = pendingCount();
    if (!confirm(n ? `${n} kayıt henüz gönderilmedi. Yine de çıkış yapılsın mı? (Kayıtlar telefonda kalır.)` : 'Çıkış yapılsın mı? Kayıtlar telefonda kalır.')) return;
    // Başka bir hesapla girilirse eski hesabın "gönderildi" izleri kalmasın.
    db.synced = {}; delete db.pulled; save(true);
    saveAuth(null); render();
  }
});

window.addEventListener('online', scheduleSync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') scheduleSync();
  else if (auth && pendingCount()) runSync(); // uygulamadan çıkarken bekleyenleri hemen gönder
});
setInterval(() => { if (auth && pendingCount()) runSync(); }, 60000);
scheduleSync();
