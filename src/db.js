const API_URL = '/api/db';
const AUTH_URL = '/api/auth';
const DRAFT_KEY = 'current';
const THEME_KEY = 'theme';
const SESSION_CATEGORIES_KEY = 'sessionCategories';
const MIGRATION_FLAG_KEY = 'logbook_migrated_to_pg_v1';

export const DEFAULT_SESSION_CATEGORIES = [
  'Entertainment',
  'College work',
  'Thinking',
  'Music',
  'Goals',
  'Projects',
];

const LEGACY_DBS = [
  { name: 'logbook-db', stores: [{ store: 'sessions', target: 'sessions' }, { store: 'draft', target: 'kv' }] },
  {
    name: 'logbook-workspace-db',
    stores: [
      { store: 'categories', target: 'categories' },
      { store: 'goals', target: 'goals' },
      { store: 'todos', target: 'todos' },
    ],
  },
  {
    name: 'logbook-habits-db',
    stores: [
      { store: 'habits', target: 'habits' },
      { store: 'habitEvents', target: 'habit_events' },
    ],
  },
  { name: 'logbook-schedule-db', stores: [{ store: 'scheduleItems', target: 'schedule_items' }] },
  { name: 'logbook-notes-db', stores: [{ store: 'notes', target: 'notes' }] },
];

let migrationPromise = null;

const cache = (globalThis.__logbookDbCache ??= {
  kv: new Map(),
  collections: new Map(),
  inflightReads: new Map(),
  writeQueues: new Map(),
  bootstrapped: false,
  bootstrapPromise: null,
});

export function clearCache() {
  cache.kv.clear();
  cache.collections.clear();
  cache.inflightReads.clear();
  cache.bootstrapped = false;
  cache.bootstrapPromise = null;
}

function enqueueWrite(queueKey, taskFn) {
  const prev = cache.writeQueues.get(queueKey) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => taskFn())
    .catch((err) => {
      console.error(`Sync error (${queueKey}):`, err);
    })
    .finally(() => {
      if (cache.writeQueues.get(queueKey) === next) {
        cache.writeQueues.delete(queueKey);
      }
    });
  cache.writeQueues.set(queueKey, next);
}

export async function preloadAllData() {
  if (cache.bootstrapped) return;
  if (!cache.bootstrapPromise) {
    cache.bootstrapPromise = (async () => {
      const data = await apiRequest(`${API_URL}?type=bootstrap`);
      const kv = data.kv || {};
      for (const [k, v] of Object.entries(kv)) {
        cache.kv.set(k, v);
      }
      const collections = data.collections || {};
      for (const [table, items] of Object.entries(collections)) {
        cache.collections.set(table, Array.isArray(items) ? items : []);
      }
      cache.bootstrapped = true;
    })().finally(() => {
      cache.bootstrapPromise = null;
    });
  }
  await cache.bootstrapPromise;
}

function readAllFromStore(db, storeName) {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains(storeName)) {
      return resolve([]);
    }
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => resolve([]);
  });
}

function openLegacyDB(name) {
  return new Promise((resolve) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function collectLegacyIndexedDBData() {
  if (typeof indexedDB === 'undefined') return null;

  let existingNames = null;
  if (typeof indexedDB.databases === 'function') {
    try {
      const list = await indexedDB.databases();
      existingNames = new Set(list.map((d) => d.name).filter(Boolean));
    } catch {
      existingNames = null;
    }
  }

  const payload = {
    kv: [],
    sessions: [],
    categories: [],
    goals: [],
    todos: [],
    habits: [],
    habit_events: [],
    schedule_items: [],
    notes: [],
  };

  let totalItems = 0;

  for (const def of LEGACY_DBS) {
    if (existingNames && !existingNames.has(def.name)) continue;
    const db = await openLegacyDB(def.name);
    if (!db) continue;

    try {
      for (const { store, target } of def.stores) {
        const rows = await readAllFromStore(db, store);
        if (rows.length === 0) continue;

        if (target === 'kv') {
          for (const row of rows) {
            if (row && row.key) {
              payload.kv.push({ key: row.key, value: row });
              totalItems += 1;
            }
          }
        } else {
          payload[target].push(...rows);
          totalItems += rows.length;
        }
      }
    } finally {
      db.close();
    }
  }

  return totalItems > 0 ? payload : null;
}

async function ensureMigrated() {
  try {
    if (localStorage.getItem(MIGRATION_FLAG_KEY) === '1') return;
  } catch {
    return;
  }

  if (!migrationPromise) {
    migrationPromise = (async () => {
      const legacyData = await collectLegacyIndexedDBData();
      if (legacyData) {
        const response = await fetch(API_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'migrate', data: legacyData }),
        });
        if (!response.ok) {
          throw new Error(`Migration failed (${response.status})`);
        }
      }
      localStorage.setItem(MIGRATION_FLAG_KEY, '1');
    })().catch((err) => {
      console.error('IndexedDB migration error:', err);
      migrationPromise = null;
    });
  }

  await migrationPromise;
}

async function authRequest(options = {}) {
  const response = await fetch(AUTH_URL, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function getCurrentUser() {
  const data = await authRequest({ method: 'GET' });
  return data.user || null;
}

export async function registerAccount({ username, password, confirmPassword }) {
  return authRequest({
    method: 'POST',
    body: JSON.stringify({ action: 'register', username, password, confirmPassword }),
  });
}

export async function loginAccount({ username, password }) {
  return authRequest({
    method: 'POST',
    body: JSON.stringify({ action: 'login', username, password }),
  });
}

export async function logoutAccount() {
  clearCache();
  return authRequest({
    method: 'POST',
    body: JSON.stringify({ action: 'logout' }),
  });
}

async function apiRequest(url, options = {}) {
  await ensureMigrated();

  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent('logbook:unauthorized'));
  }
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

async function getKV(key) {
  if (cache.kv.has(key)) return cache.kv.get(key);
  if (cache.bootstrapped) return null;
  if (cache.bootstrapPromise) {
    await cache.bootstrapPromise;
    return cache.kv.has(key) ? cache.kv.get(key) : null;
  }

  const readKey = `kv:${key}`;
  if (!cache.inflightReads.has(readKey)) {
    const p = apiRequest(`${API_URL}?type=kv&key=${encodeURIComponent(key)}`)
      .then((data) => {
        const val = data.value ?? null;
        cache.kv.set(key, val);
        return val;
      })
      .finally(() => cache.inflightReads.delete(readKey));
    cache.inflightReads.set(readKey, p);
  }
  return cache.inflightReads.get(readKey);
}

async function putKV(key, value) {
  cache.kv.set(key, value ?? null);
  enqueueWrite(`kv:${key}`, () =>
    apiRequest(API_URL, {
      method: 'PUT',
      body: JSON.stringify({ type: 'kv', key, value }),
    })
  );
}

async function deleteKV(key) {
  cache.kv.set(key, null);
  enqueueWrite(`kv:${key}`, () =>
    apiRequest(`${API_URL}?type=kv&key=${encodeURIComponent(key)}`, {
      method: 'DELETE',
    })
  );
}

async function getCollection(table) {
  if (cache.collections.has(table)) {
    return [...cache.collections.get(table)];
  }
  if (cache.bootstrapPromise) {
    await cache.bootstrapPromise;
    if (cache.collections.has(table)) {
      return [...cache.collections.get(table)];
    }
  }

  const readKey = `col:${table}`;
  if (!cache.inflightReads.has(readKey)) {
    const p = apiRequest(`${API_URL}?type=collection&table=${encodeURIComponent(table)}`)
      .then((data) => {
        const items = Array.isArray(data.items) ? data.items : [];
        cache.collections.set(table, items);
        return items;
      })
      .finally(() => cache.inflightReads.delete(readKey));
    cache.inflightReads.set(readKey, p);
  }
  const items = await cache.inflightReads.get(readKey);
  return [...items];
}

async function saveCollectionItem(table, item) {
  const existing = cache.collections.get(table) || [];
  const idStr = String(item.id);
  const idx = existing.findIndex((entry) => String(entry.id) === idStr);
  const next = [...existing];
  if (idx >= 0) {
    next[idx] = item;
  } else {
    next.push(item);
  }
  cache.collections.set(table, next);

  enqueueWrite(`col:${table}:${idStr}`, () =>
    apiRequest(API_URL, {
      method: 'PUT',
      body: JSON.stringify({ type: 'collection', table, item }),
    })
  );
}

async function deleteCollectionItem(table, id) {
  const idStr = String(id);
  if (cache.collections.has(table)) {
    cache.collections.set(
      table,
      cache.collections.get(table).filter((entry) => String(entry.id) !== idStr)
    );
  }

  enqueueWrite(`col:${table}:${idStr}`, () =>
    apiRequest(
      `${API_URL}?type=collection&table=${encodeURIComponent(table)}&id=${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    )
  );
}

export async function getDraft() {
  return getKV(DRAFT_KEY);
}

export async function saveDraft(draft) {
  await putKV(DRAFT_KEY, { ...draft, key: DRAFT_KEY });
}

export async function clearDraft() {
  await deleteKV(DRAFT_KEY);
}

export async function getThemePreference() {
  const result = await getKV(THEME_KEY);
  return result?.value === 'dark' ? 'dark' : 'light';
}

export async function saveThemePreference(theme) {
  await putKV(THEME_KEY, { key: THEME_KEY, value: theme });
}

export async function getSessionCategories() {
  const result = await getKV(SESSION_CATEGORIES_KEY);
  if (result && Array.isArray(result.value)) {
    return result.value;
  }
  return [...DEFAULT_SESSION_CATEGORIES];
}

export async function saveSessionCategories(categories) {
  await putKV(SESSION_CATEGORIES_KEY, { key: SESSION_CATEGORIES_KEY, value: categories });
}

export async function getAllSessions() {
  const sessions = await getCollection('sessions');
  return sessions.sort((a, b) => a.startTime - b.startTime);
}

export async function saveSession(session) {
  await saveCollectionItem('sessions', session);
}

export async function updateSession(id, updates) {
  const idStr = String(id);
  if (cache.collections.has('sessions')) {
    cache.collections.set(
      'sessions',
      cache.collections.get('sessions').map((s) =>
        String(s.id) === idStr
          ? {
              ...s,
              name: updates.name,
              description: updates.description,
              startTime: typeof updates.startTime === 'number' ? updates.startTime : s.startTime,
              endTime: typeof updates.endTime === 'number' ? updates.endTime : s.endTime,
            }
          : s
      )
    );
  }

  enqueueWrite(`col:sessions:${idStr}`, () =>
    apiRequest(API_URL, {
      method: 'PATCH',
      body: JSON.stringify({ type: 'session', id, updates }),
    })
  );
}

export async function deleteSession(id) {
  await deleteCollectionItem('sessions', id);
}

/* Categories */
export async function getAllCategories() {
  const items = await getCollection('categories');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveCategory(category) {
  await saveCollectionItem('categories', category);
}

/* Goals */
export async function getAllGoals() {
  const items = await getCollection('goals');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveGoal(goal) {
  await saveCollectionItem('goals', goal);
}

export async function deleteGoal(id) {
  await deleteCollectionItem('goals', id);
}

export async function toggleGoalCurrent(id) {
  const idStr = String(id);
  if (cache.collections.has('goals')) {
    cache.collections.set(
      'goals',
      cache.collections
        .get('goals')
        .map((g) => (String(g.id) === idStr ? { ...g, isCurrent: !g.isCurrent } : g))
    );
  }

  enqueueWrite(`col:goals:${idStr}`, () =>
    apiRequest(API_URL, {
      method: 'PATCH',
      body: JSON.stringify({ type: 'toggleGoalCurrent', id }),
    })
  );
}

/* Projects */
export async function getAllProjects() {
  const items = await getCollection('projects');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveProject(project) {
  await saveCollectionItem('projects', project);
}

export async function deleteProject(id) {
  await deleteCollectionItem('projects', id);
}

/* Todos */
export async function getAllTodos() {
  const items = await getCollection('todos');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveTodo(todo) {
  await saveCollectionItem('todos', todo);
}

export async function deleteTodo(id) {
  await deleteCollectionItem('todos', id);
}

/* Habits */
export async function getAllHabits() {
  const items = await getCollection('habits');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveHabit(habit) {
  await saveCollectionItem('habits', habit);
}

export async function deleteHabit(id) {
  await deleteCollectionItem('habits', id);
}

export async function getAllHabitEvents() {
  const items = await getCollection('habit_events');
  return items.sort((a, b) => b.timestamp - a.timestamp);
}

export async function saveHabitEvent(event) {
  await saveCollectionItem('habit_events', event);
}

export async function deleteHabitEvent(id) {
  await deleteCollectionItem('habit_events', id);
}

/* Schedule */
export async function getAllScheduleItems() {
  const items = await getCollection('schedule_items');
  return items.sort((a, b) => a.startTime - b.startTime);
}

export async function saveScheduleItem(item) {
  await saveCollectionItem('schedule_items', item);
}

export async function deleteScheduleItem(id) {
  await deleteCollectionItem('schedule_items', id);
}

/* Nested Notes */
export async function getAllNotes() {
  const items = await getCollection('notes');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveNote(note) {
  await saveCollectionItem('notes', note);
}

export async function deleteNote(id) {
  await deleteCollectionItem('notes', id);
}
