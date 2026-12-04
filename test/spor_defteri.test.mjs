import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeElement() {
  return {
    textContent: '',
    innerHTML: '',
    value: '',
    style: {},
    className: '',
    open: false,
    scrollHeight: 0,
    dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    click() {},
  };
}

function createAppEnv({ fetchImpl, onLine = true, initialStorage = {} } = {}) {
  const store = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  const elements = new Map(['view', 'title', 'topRight', 'dlg', 'importFile'].map((id) => [id, makeElement()]));
  const document = {
    activeElement: null,
    visibilityState: 'visible',
    getElementById: (id) => elements.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const windowObj = {
    addEventListener() {},
    scrollTo() {},
  };
  const navigatorObj = {
    onLine,
    storage: {},
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Promise,
    URL,
    AbortController,
    encodeURIComponent,
    localStorage,
    document,
    window: windowObj,
    navigator: navigatorObj,
    location: { protocol: 'https:', origin: 'https://example.test' },
    fetch: fetchImpl || (async () => { throw new Error('Unexpected fetch call'); }),
    setTimeout: (fn) => {
      // Return a dummy handle; tests invoke sync explicitly.
      void fn;
      return 1;
    },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: (fn) => fn(),
    alert() {},
    confirm: () => true,
  };

  const ctx = vm.createContext(sandbox);
  for (const file of ['exercises.js', 'config.js', 'app.js', 'sync.js']) {
    const src = readFileSync(join(ROOT, file), 'utf8');
    vm.runInContext(src, ctx, { filename: file });
  }

  const api = vm.runInContext(`({
    getDb: () => db,
    setDb: (next) => { db = next; },
    getAuth: () => auth,
    setAuth: (next) => { saveAuth(next); },
    getSync: () => sync,
    GROUPS,
    LIBRARY,
    DEFAULT_EXERCISES,
    TYPES,
    num,
    fmtSec,
    esc,
    libId,
    mergeLibrary,
    workoutStats,
    previousSets,
    suggestion,
    fmtSet,
    pending,
    pendingCount,
    pull,
    push,
    runSync,
    timedFetch,
    accessToken,
    cloudReady,
  })`, ctx);

  return { api, store, navigatorObj };
}

test('exercise library contains 138 valid built-in exercises with unique deterministic IDs', () => {
  const { api } = createAppEnv();
  assert.equal(api.DEFAULT_EXERCISES.length, 138);
  const validGroups = new Set(api.GROUPS);
  const validTypes = new Set(Object.keys(api.TYPES));
  const ids = new Set();

  for (const ex of api.DEFAULT_EXERCISES) {
    assert.ok(ex.name.trim().length > 0);
    assert.ok(validGroups.has(ex.group), `invalid group: ${ex.group}`);
    assert.ok(validTypes.has(ex.type), `invalid type: ${ex.type}`);
    const id = api.libId(ex.name);
    assert.ok(id.startsWith('lib-'));
    assert.ok(!ids.has(id), `duplicate libId: ${id}`);
    ids.add(id);
  }
});

test('num parses dots, Turkish commas, whitespace, and rejects invalid input', () => {
  const { api } = createAppEnv();
  assert.equal(api.num('82,5'), 82.5);
  assert.equal(api.num(' 100.25 '), 100.25);
  assert.equal(api.num('0'), 0);
  assert.equal(api.num(''), null);
  assert.equal(api.num(null), null);
  assert.equal(api.num('abc'), null);
});

test('fmtSec formats durations in mm:ss and hh:mm:ss', () => {
  const { api } = createAppEnv();
  assert.equal(api.fmtSec(null), '–');
  assert.equal(api.fmtSec(0), '0:00');
  assert.equal(api.fmtSec(65), '1:05');
  assert.equal(api.fmtSec(3661), '1:01:01');
  assert.equal(api.fmtSec(-10), '0:00');
});

test('esc escapes HTML special characters to prevent XSS', () => {
  const { api } = createAppEnv();
  assert.equal(
    api.esc(`<img src="x" onerror='alert(1)'> &`),
    '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp;',
  );
});

test('mergeLibrary preserves custom exercises and avoids duplicating built-ins', () => {
  const { api } = createAppEnv();
  const custom = { id: 'custom-1', name: 'Zercher Squat', group: 'Ön bacak', type: 'w', custom: true, updatedAt: '2026-12-01T10:00:00.000Z' };
  const d = { version: 2, exercises: [custom], workouts: [], activeWorkoutId: null };
  api.mergeLibrary(d);
  assert.equal(d.exercises.length, 139);
  api.mergeLibrary(d);
  assert.equal(d.exercises.length, 139);
  assert.ok(d.exercises.some((e) => e.id === 'custom-1'));
});

test('workoutStats counts completed sets and weight volume while ignoring undone sets and cardio', () => {
  const { api } = createAppEnv();
  const benchId = api.libId('Bench Press (Barbell)');
  const runId = api.libId('Koşu Bandı');
  const workout = {
    id: 'w1',
    startedAt: '2026-12-01T10:00:00.000Z',
    entries: [
      {
        id: 'e1',
        exerciseId: benchId,
        sets: [
          { id: 's1', weight: 80, reps: 8, done: true },
          { id: 's2', weight: 80, reps: 6, done: true },
          { id: 's3', weight: 80, reps: 10, done: false },
        ],
      },
      {
        id: 'e2',
        exerciseId: runId,
        sets: [{ id: 's4', min: 20, dist: 3.5, done: true }],
      },
    ],
  };
  const stats = api.workoutStats(workout);
  assert.deepEqual({ ...stats }, { sets: 3, vol: 1120, exercises: 2 });
});

test('previousSets and suggestion resolve values from current entry first, then previous workout', () => {
  const { api } = createAppEnv();
  const db = api.getDb();
  const squatId = api.libId('Squat (Barbell)');
  const prevWorkout = {
    id: 'w-old',
    startedAt: '2026-11-28T10:00:00.000Z',
    finishedAt: '2026-11-28T11:00:00.000Z',
    entries: [{
      id: 'en-old',
      exerciseId: squatId,
      sets: [
        { id: 's1', weight: 100, reps: 5, done: true },
        { id: 's2', weight: 105, reps: 5, done: true },
      ],
    }],
  };
  const currentWorkout = {
    id: 'w-now',
    startedAt: '2026-12-02T10:00:00.000Z',
    entries: [{
      id: 'en-now',
      exerciseId: squatId,
      sets: [
        { id: 's1', weight: 110, reps: 5, done: true },
        { id: 's2', weight: null, reps: null, done: false },
      ],
    }],
  };
  db.workouts.push(prevWorkout, currentWorkout);

  const prev = api.previousSets(squatId, currentWorkout);
  assert.equal(prev.workout.id, 'w-old');
  // Set index 1 falls back to previous set in the same workout (110), not old workout (105)
  assert.equal(api.suggestion(currentWorkout.entries[0], 1, prev, 'weight'), 110);
  // Set index 0 with empty entry falls back to previous workout's set 0 (100)
  const freshEntry = { id: 'en-2', exerciseId: squatId, sets: [{ id: 's0', weight: null, reps: null, done: false }] };
  assert.equal(api.suggestion(freshEntry, 0, prev, 'weight'), 100);
});

test('fmtSet formats weight/RIR, timed, and cardio sets cleanly', () => {
  const { api } = createAppEnv();
  assert.equal(api.fmtSet({ type: 'w' }, { weight: 60, reps: 10, rir: 2 }), '60 × 10 @2');
  assert.equal(api.fmtSet({ type: 'w' }, { weight: 60, reps: 10, rir: 5 }), '60 × 10 @5+');
  assert.equal(api.fmtSet({ type: 't' }, { weight: 10, dur: 45 }), '+10 kg × 45 sn');
  assert.equal(api.fmtSet({ type: 'c' }, { min: 30, dist: 5 }), '30 dk · 5 km');
});

test('sync pull applies Last-Write-Wins without timestamp cursors and avoids unnecessary payload fetches', async () => {
  const calls = [];
  const remoteWorkouts = [
    { id: 'w-remote-newer', updated_at: '2026-12-03T12:00:00.000Z', data: { id: 'w-remote-newer', note: 'from cloud', entries: [], startedAt: '2026-12-03T11:00:00.000Z', updatedAt: '2026-12-03T12:00:00.000Z' } },
    { id: 'w-local-newer', updated_at: '2026-12-01T10:00:00.000Z', data: { id: 'w-local-newer', note: 'stale cloud', entries: [], startedAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' } },
    { id: 'w-same', updated_at: '2026-12-02T10:00:00.000Z', data: { id: 'w-same', note: 'same', entries: [], startedAt: '2026-12-02T09:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z' } },
    { id: 'w-only-remote', updated_at: '2026-12-04T08:00:00.000Z', data: { id: 'w-only-remote', note: 'new from phone', entries: [], startedAt: '2026-12-04T07:00:00.000Z', updatedAt: '2026-12-04T08:00:00.000Z' } },
  ];

  const fetchImpl = async (url) => {
    calls.push(url);
    const u = new URL(url);
    const table = u.pathname.split('/').pop();
    const select = u.searchParams.get('select');
    if (table === 'exercises') {
      return { ok: true, status: 200, text: async () => JSON.stringify([]) };
    }
    if (select === 'id,updated_at') {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(remoteWorkouts.map(({ id, updated_at }) => ({ id, updated_at }))),
      };
    }
    const idFilter = u.searchParams.get('id') || '';
    const wanted = idFilter.replace(/^in\.\(/, '').replace(/\)$/, '').split(',').map(decodeURIComponent);
    const rows = remoteWorkouts.filter((r) => wanted.includes(r.id)).map(({ id, data }) => ({ id, data }));
    return { ok: true, status: 200, text: async () => JSON.stringify(rows) };
  };

  const { api } = createAppEnv({ fetchImpl });
  api.setAuth({ access: 'tok', refresh: 'ref', exp: Date.now() + 60_000, email: 'u@example.test' });
  const db = api.getDb();
  db.synced = {};
  db.workouts = [
    { id: 'w-remote-newer', note: 'old local', entries: [], startedAt: '2026-12-03T11:00:00.000Z', updatedAt: '2026-12-03T10:00:00.000Z' },
    { id: 'w-local-newer', note: 'fresh local', entries: [], startedAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-04T09:00:00.000Z' },
    { id: 'w-same', note: 'same', entries: [], startedAt: '2026-12-02T09:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z' },
  ];

  const changed = await api.pull();
  assert.equal(changed, true);

  const byId = new Map(db.workouts.map((w) => [w.id, w]));
  assert.equal(byId.get('w-remote-newer').note, 'from cloud');
  assert.equal(byId.get('w-local-newer').note, 'fresh local');
  assert.equal(byId.get('w-only-remote').note, 'new from phone');
  assert.equal(db.synced['w:w-same'], '2026-12-02T10:00:00.000Z');
  assert.equal(db.synced['w:w-local-newer'], undefined);

  // Only w-remote-newer and w-only-remote should be fetched in the payload query
  const payloadCalls = calls.filter((c) => c.includes('select=id,data'));
  assert.equal(payloadCalls.length, 1);
  assert.ok(payloadCalls[0].includes('w-remote-newer'));
  assert.ok(payloadCalls[0].includes('w-only-remote'));
  assert.ok(!payloadCalls[0].includes('w-same'));
  assert.ok(!payloadCalls[0].includes('w-local-newer'));
});

test('sync push upserts pending records and updates synced markers', async () => {
  const posted = [];
  const fetchImpl = async (url, opts) => {
    posted.push({ url, method: opts.method, body: JSON.parse(opts.body) });
    return { ok: true, status: 201, text: async () => '' };
  };

  const { api } = createAppEnv({ fetchImpl });
  api.setAuth({ access: 'tok', refresh: 'ref', exp: Date.now() + 60_000, email: 'u@example.test' });
  const db = api.getDb();
  // Mark all default exercises as already synced, leave 1 workout pending
  db.synced = Object.fromEntries(db.exercises.map((e) => ['e:' + e.id, e.updatedAt]));
  db.workouts = [{ id: 'w-1', note: 'push day', entries: [], startedAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-04T10:30:00.000Z' }];

  assert.equal(api.pendingCount(), 1);
  await api.push();
  assert.equal(api.pendingCount(), 0);
  assert.equal(posted.length, 1);
  assert.ok(posted[0].url.includes('/rest/v1/workouts?on_conflict=id'));
  assert.equal(posted[0].body[0].id, 'w-1');
  assert.equal(db.synced['w:w-1'], '2026-12-04T10:30:00.000Z');
});

test('accessToken refreshes expired JWT automatically', async () => {
  let refreshed = false;
  const fetchImpl = async (url) => {
    assert.ok(url.includes('/auth/v1/token?grant_type=refresh_token'));
    refreshed = true;
    return {
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600, user: { email: 'u@example.test' } }),
    };
  };

  const { api } = createAppEnv({ fetchImpl });
  api.setAuth({ access: 'expired', refresh: 'old-refresh', exp: Date.now() - 1000, email: 'u@example.test' });
  const tok = await api.accessToken();
  assert.equal(refreshed, true);
  assert.equal(tok, 'new-access');
  assert.equal(api.getAuth().refresh, 'new-refresh');
});

test('runSync reports offline status without making network calls when offline', async () => {
  let fetchCalled = false;
  const { api } = createAppEnv({
    onLine: false,
    fetchImpl: async () => { fetchCalled = true; return { ok: true, status: 200, text: async () => '' }; },
  });
  api.setAuth({ access: 'tok', refresh: 'ref', exp: Date.now() + 60_000, email: 'u@example.test' });
  await api.runSync();
  assert.equal(fetchCalled, false);
  assert.ok(api.getSync().error.includes('İnternet yok'));
});

test('timedFetch translates AbortError into a user-friendly timeout message', async () => {
  const { api } = createAppEnv({
    fetchImpl: async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    },
  });
  await assert.rejects(
    () => api.timedFetch('https://example.test/ping'),
    /Sunucu yanıt vermedi/,
  );
});
