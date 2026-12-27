const DB_NAME = 'logbook-db';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';
const DRAFT_STORE = 'draft';
const DRAFT_KEY = 'current';
const THEME_KEY = 'theme';
const SESSION_CATEGORIES_KEY = 'sessionCategories';

export const DEFAULT_SESSION_CATEGORIES = [
  'Entertainment',
  'College work',
  'Thinking',
  'Music',
  'Goals',
  'Projects',
];

const WORKSPACE_DB_NAME = 'logbook-workspace-db';
const WORKSPACE_DB_VERSION = 1;
const CATEGORIES_STORE = 'categories';
const GOALS_STORE = 'goals';
const TODOS_STORE = 'todos';

const HABITS_DB_NAME = 'logbook-habits-db';
const HABITS_DB_VERSION = 1;
const HABITS_STORE = 'habits';
const HABIT_EVENTS_STORE = 'habitEvents';

const SCHEDULE_DB_NAME = 'logbook-schedule-db';
const SCHEDULE_DB_VERSION = 1;
const SCHEDULE_STORE = 'scheduleItems';

const NOTES_DB_NAME = 'logbook-notes-db';
const NOTES_DB_VERSION = 1;
const NOTES_STORE = 'notes';

let dbPromise = null;
let workspaceDbPromise = null;
let habitsDbPromise = null;
let scheduleDbPromise = null;
let notesDbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        db.createObjectStore(DRAFT_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function openWorkspaceDB() {
  if (workspaceDbPromise) return workspaceDbPromise;

  workspaceDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(WORKSPACE_DB_NAME, WORKSPACE_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CATEGORIES_STORE)) {
        db.createObjectStore(CATEGORIES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(GOALS_STORE)) {
        db.createObjectStore(GOALS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(TODOS_STORE)) {
        db.createObjectStore(TODOS_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        workspaceDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });

  return workspaceDbPromise;
}

function openHabitsDB() {
  if (habitsDbPromise) return habitsDbPromise;

  habitsDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(HABITS_DB_NAME, HABITS_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(HABITS_STORE)) {
        db.createObjectStore(HABITS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(HABIT_EVENTS_STORE)) {
        db.createObjectStore(HABIT_EVENTS_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        habitsDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });

  return habitsDbPromise;
}

function openScheduleDB() {
  if (scheduleDbPromise) return scheduleDbPromise;

  scheduleDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(SCHEDULE_DB_NAME, SCHEDULE_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SCHEDULE_STORE)) {
        db.createObjectStore(SCHEDULE_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        scheduleDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });

  return scheduleDbPromise;
}

function openNotesDB() {
  if (notesDbPromise) return notesDbPromise;

  notesDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(NOTES_DB_NAME, NOTES_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(NOTES_STORE)) {
        db.createObjectStore(NOTES_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        notesDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });

  return notesDbPromise;
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getDraft() {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readonly');
  const result = await reqToPromise(tx.objectStore(DRAFT_STORE).get(DRAFT_KEY));
  return result || null;
}

export async function saveDraft(draft) {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readwrite');
  tx.objectStore(DRAFT_STORE).put({ ...draft, key: DRAFT_KEY });
  await txDone(tx);
}

export async function clearDraft() {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readwrite');
  tx.objectStore(DRAFT_STORE).delete(DRAFT_KEY);
  await txDone(tx);
}

export async function getThemePreference() {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readonly');
  const result = await reqToPromise(tx.objectStore(DRAFT_STORE).get(THEME_KEY));
  return result?.value === 'dark' ? 'dark' : 'light';
}

export async function saveThemePreference(theme) {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readwrite');
  tx.objectStore(DRAFT_STORE).put({ key: THEME_KEY, value: theme });
  await txDone(tx);
}

export async function getSessionCategories() {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readonly');
  const result = await reqToPromise(tx.objectStore(DRAFT_STORE).get(SESSION_CATEGORIES_KEY));
  if (result && Array.isArray(result.value)) {
    return result.value;
  }
  return [...DEFAULT_SESSION_CATEGORIES];
}

export async function saveSessionCategories(categories) {
  const db = await openDB();
  const tx = db.transaction(DRAFT_STORE, 'readwrite');
  tx.objectStore(DRAFT_STORE).put({ key: SESSION_CATEGORIES_KEY, value: categories });
  await txDone(tx);
}

export async function getAllSessions() {
  const db = await openDB();
  const tx = db.transaction(SESSIONS_STORE, 'readonly');
  const sessions = await reqToPromise(tx.objectStore(SESSIONS_STORE).getAll());
  return sessions.sort((a, b) => a.startTime - b.startTime);
}

export async function saveSession(session) {
  const db = await openDB();
  const tx = db.transaction(SESSIONS_STORE, 'readwrite');
  tx.objectStore(SESSIONS_STORE).put(session);
  await txDone(tx);
}

export async function updateSession(id, updates) {
  const db = await openDB();
  const tx = db.transaction(SESSIONS_STORE, 'readwrite');
  const store = tx.objectStore(SESSIONS_STORE);
  const existing = await reqToPromise(store.get(id));
  if (!existing) {
    throw new Error('Session not found');
  }
  store.put({
    ...existing,
    name: updates.name,
    description: updates.description,
    startTime: typeof updates.startTime === 'number' ? updates.startTime : existing.startTime,
    endTime: typeof updates.endTime === 'number' ? updates.endTime : existing.endTime,
  });
  await txDone(tx);
}

export async function deleteSession(id) {
  const db = await openDB();
  const tx = db.transaction(SESSIONS_STORE, 'readwrite');
  tx.objectStore(SESSIONS_STORE).delete(id);
  await txDone(tx);
}

/* Categories */
export async function getAllCategories() {
  const db = await openWorkspaceDB();
  const tx = db.transaction(CATEGORIES_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(CATEGORIES_STORE).getAll());
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveCategory(category) {
  const db = await openWorkspaceDB();
  const tx = db.transaction(CATEGORIES_STORE, 'readwrite');
  tx.objectStore(CATEGORIES_STORE).put(category);
  await txDone(tx);
}

/* Goals */
export async function getAllGoals() {
  const db = await openWorkspaceDB();
  const tx = db.transaction(GOALS_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(GOALS_STORE).getAll());
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveGoal(goal) {
  const db = await openWorkspaceDB();
  const tx = db.transaction(GOALS_STORE, 'readwrite');
  tx.objectStore(GOALS_STORE).put(goal);
  await txDone(tx);
}

export async function toggleGoalCurrent(id) {
  const db = await openWorkspaceDB();
  const tx = db.transaction(GOALS_STORE, 'readwrite');
  const store = tx.objectStore(GOALS_STORE);
  const existing = await reqToPromise(store.get(id));
  if (!existing) return;
  store.put({ ...existing, isCurrent: !existing.isCurrent });
  await txDone(tx);
}

/* Todos */
export async function getAllTodos() {
  const db = await openWorkspaceDB();
  const tx = db.transaction(TODOS_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(TODOS_STORE).getAll());
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveTodo(todo) {
  const db = await openWorkspaceDB();
  const tx = db.transaction(TODOS_STORE, 'readwrite');
  tx.objectStore(TODOS_STORE).put(todo);
  await txDone(tx);
}

export async function deleteTodo(id) {
  const db = await openWorkspaceDB();
  const tx = db.transaction(TODOS_STORE, 'readwrite');
  tx.objectStore(TODOS_STORE).delete(id);
  await txDone(tx);
}

/* Habits */
export async function getAllHabits() {
  const db = await openHabitsDB();
  const tx = db.transaction(HABITS_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(HABITS_STORE).getAll());
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveHabit(habit) {
  const db = await openHabitsDB();
  const tx = db.transaction(HABITS_STORE, 'readwrite');
  tx.objectStore(HABITS_STORE).put(habit);
  await txDone(tx);
}

export async function deleteHabit(id) {
  const db = await openHabitsDB();
  const tx = db.transaction([HABITS_STORE, HABIT_EVENTS_STORE], 'readwrite');
  tx.objectStore(HABITS_STORE).delete(id);
  const eventsStore = tx.objectStore(HABIT_EVENTS_STORE);
  const events = await reqToPromise(eventsStore.getAll());
  for (const ev of events) {
    if (ev.habitId === id) {
      eventsStore.delete(ev.id);
    }
  }
  await txDone(tx);
}

export async function getAllHabitEvents() {
  const db = await openHabitsDB();
  const tx = db.transaction(HABIT_EVENTS_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(HABIT_EVENTS_STORE).getAll());
  return items.sort((a, b) => b.timestamp - a.timestamp);
}

export async function saveHabitEvent(event) {
  const db = await openHabitsDB();
  const tx = db.transaction(HABIT_EVENTS_STORE, 'readwrite');
  tx.objectStore(HABIT_EVENTS_STORE).put(event);
  await txDone(tx);
}

export async function deleteHabitEvent(id) {
  const db = await openHabitsDB();
  const tx = db.transaction(HABIT_EVENTS_STORE, 'readwrite');
  tx.objectStore(HABIT_EVENTS_STORE).delete(id);
  await txDone(tx);
}

/* Schedule */
export async function getAllScheduleItems() {
  const db = await openScheduleDB();
  const tx = db.transaction(SCHEDULE_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(SCHEDULE_STORE).getAll());
  return items.sort((a, b) => a.startTime - b.startTime);
}

export async function saveScheduleItem(item) {
  const db = await openScheduleDB();
  const tx = db.transaction(SCHEDULE_STORE, 'readwrite');
  tx.objectStore(SCHEDULE_STORE).put(item);
  await txDone(tx);
}

export async function deleteScheduleItem(id) {
  const db = await openScheduleDB();
  const tx = db.transaction(SCHEDULE_STORE, 'readwrite');
  tx.objectStore(SCHEDULE_STORE).delete(id);
  await txDone(tx);
}

/* Nested Notes */
export async function getAllNotes() {
  const db = await openNotesDB();
  const tx = db.transaction(NOTES_STORE, 'readonly');
  const items = await reqToPromise(tx.objectStore(NOTES_STORE).getAll());
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveNote(note) {
  const db = await openNotesDB();
  const tx = db.transaction(NOTES_STORE, 'readwrite');
  tx.objectStore(NOTES_STORE).put(note);
  await txDone(tx);
}

export async function deleteNote(id) {
  const db = await openNotesDB();
  const tx = db.transaction(NOTES_STORE, 'readwrite');
  tx.objectStore(NOTES_STORE).delete(id);
  await txDone(tx);
}
