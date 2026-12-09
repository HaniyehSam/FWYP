// Tiny IndexedDB key/value wrapper. Falls back to memory if IndexedDB is unavailable.
const Store = (() => {
  const DB = 'fwyp';
  const OS = 'kv';
  const mem = new Map();
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('no indexedDB'));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(OS);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(err => {
      console.warn('storage: using memory only', err);
      return null;
    });
    return dbp;
  }

  function run(mode, fn) {
    return open().then(db => {
      if (!db) { const r = fn(null); return r && r.result; }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(OS, mode);
        const req = fn(tx.objectStore(OS));
        tx.oncomplete = () => resolve(req && req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    });
  }

  return {
    get: key => run('readonly', os => os ? os.get(key) : { result: mem.get(key) }),
    set: (key, val) => run('readwrite', os => os ? os.put(val, key) : (mem.set(key, val), null)),
    del: key => run('readwrite', os => os ? os.delete(key) : (mem.delete(key), null)),
    keys: () => run('readonly', os => os ? os.getAllKeys() : { result: [...mem.keys()] }),
  };
})();
