const DB_NAME = 'devspeak';
const STORE_NAME = 'recordings';

function toPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openStore(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(STORE_NAME);
  };
  const database = await toPromise(request);
  const transaction = database.transaction(STORE_NAME, mode);
  transaction.oncomplete = () => database.close();
  return transaction.objectStore(STORE_NAME);
}

export async function saveRecordingFile(id: string, uri: string): Promise<void> {
  const response = await fetch(uri);
  const blob = await response.blob();
  const store = await openStore('readwrite');
  await toPromise(store.put(blob, id));
  URL.revokeObjectURL(uri);
}

export async function openRecordingFile(id: string): Promise<string | null> {
  const store = await openStore('readonly');
  const blob: unknown = await toPromise(store.get(id));
  return blob instanceof Blob ? URL.createObjectURL(blob) : null;
}

export async function deleteRecordingFile(id: string): Promise<void> {
  const store = await openStore('readwrite');
  await toPromise(store.delete(id));
}
