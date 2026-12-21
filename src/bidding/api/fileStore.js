// Stores the documents attached to orders (screener, questionnaire, brief...) in this browser's IndexedDB, which
// has room for real files (localStorage, where the rest of the demo data lives, does not). Orders only keep
// { id, name, size, mime, type } per document. With a backend, replace both functions with upload / download calls.
const DB_NAME = 'dx-bidding-files';
const STORE = 'files';

const open = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const run = async (mode, fn) => {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

export const saveFile = (id, file) => run('readwrite', (store) => store.put(file, id));

// The stored File, or null when this browser does not have it.
export const loadFile = (id) => run('readonly', (store) => store.get(id)).then((file) => file || null);

// Saves a stored document to the user's computer. Resolves false when this browser does not have the file.
export const downloadDocument = async (doc) => {
  const file = await loadFile(doc.id);
  if (!file) return false;
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};
