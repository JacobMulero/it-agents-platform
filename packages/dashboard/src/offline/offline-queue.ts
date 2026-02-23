export interface OfflineAction {
  id: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  createdAt: string;
}

const STORAGE_KEY = 'it-agents-offline-actions';
const DB_NAME = 'it-agents-offline';
const STORE_NAME = 'actions';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function readLocalStorage(): OfflineAction[] {
  if (typeof localStorage === 'undefined') return [];
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as OfflineAction[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalStorage(actions: OfflineAction[]) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(actions));
}

async function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function enqueueOfflineAction(action: OfflineAction): Promise<void> {
  if (!hasIndexedDb()) {
    const actions = readLocalStorage();
    actions.push(action);
    writeLocalStorage(actions);
    return;
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(action);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineActions(): Promise<OfflineAction[]> {
  if (!hasIndexedDb()) {
    return readLocalStorage();
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();
    request.onsuccess = () => resolve((request.result as OfflineAction[]) ?? []);
    request.onerror = () => reject(request.error);
  });
}

export async function removeOfflineAction(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    const actions = readLocalStorage().filter((item) => item.id !== id);
    writeLocalStorage(actions);
    return;
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearOfflineQueue(): Promise<void> {
  if (!hasIndexedDb()) {
    writeLocalStorage([]);
    return;
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function processOfflineQueue(client: {
  post: (path: string, body?: unknown) => Promise<unknown>;
  put: (path: string, body?: unknown) => Promise<unknown>;
  patch: (path: string, body?: unknown) => Promise<unknown>;
  del: (path: string) => Promise<unknown>;
}): Promise<void> {
  const actions = await listOfflineActions();
  for (const action of actions) {
    try {
      if (action.method === 'POST') {
        await client.post(action.path, action.body);
      } else if (action.method === 'PUT') {
        await client.put(action.path, action.body);
      } else if (action.method === 'PATCH') {
        await client.patch(action.path, action.body);
      } else if (action.method === 'DELETE') {
        await client.del(action.path);
      }
      await removeOfflineAction(action.id);
    } catch (error) {
      break;
    }
  }
}
