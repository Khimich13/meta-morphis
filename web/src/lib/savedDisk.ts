// The app's saved values on the device, in the browser's IndexedDB: a
// database whose room is a share of the device's free space, where
// localStorage, used before, allows a site about 5 MB (issue #89). It
// holds named text values, as localStorage did, in one store.
//
// storage.ts keeps a copy of them in memory, so the screens read them at
// once: this file only reads them all as the app opens, and writes the
// changes.

/** Where the saved values are kept: IndexedDB, or a stand-in in tests */
export interface Disk {
  /** Everything saved, by key */
  readAll(): Promise<Map<string, string>>;
  /**
   * Saves the changes all together or not at all: a null value removes
   * its key, and `replace` removes every key first. False when they
   * couldn't be saved: the device is full or storage is switched off.
   */
  write(changes: ReadonlyMap<string, string | null>, replace: boolean): Promise<boolean>;
}

const DATABASE = 'meta-morphis';
/** The one store, of text values by key */
const STORE = 'saved';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    // The first time on this device: make the store
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB did not open'));
  });
}

/** The database, opened; rejects when storage is switched off */
export async function openDisk(): Promise<Disk> {
  let database = await openDatabase();
  let closed = false;
  const watch = () => {
    // The browser can close the connection under the app, as Safari has
    // done to an app left in the background
    database.onclose = () => {
      closed = true;
    };
  };
  watch();

  /** A transaction on the store, opening the database again if it was closed */
  async function transaction(mode: IDBTransactionMode): Promise<IDBTransaction> {
    if (!closed) {
      try {
        return database.transaction(STORE, mode);
      } catch {
        // Closed without saying so: open it again below
      }
    }
    database = await openDatabase();
    closed = false;
    watch();
    return database.transaction(STORE, mode);
  }

  return {
    async readAll() {
      const store = (await transaction('readonly')).objectStore(STORE);
      return new Promise((resolve, reject) => {
        const values = new Map<string, string>();
        const request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor === null) {
            resolve(values);
            return;
          }
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            values.set(cursor.key, cursor.value);
          }
          cursor.continue();
        };
        request.onerror = () => reject(request.error ?? new Error('IndexedDB did not read'));
      });
    },

    async write(changes, replace) {
      let done: IDBTransaction;
      try {
        done = await transaction('readwrite');
      } catch {
        return false;
      }
      return new Promise((resolve) => {
        done.oncomplete = () => resolve(true);
        // A full device aborts the transaction: nothing in it is saved
        done.onabort = () => resolve(false);
        try {
          const store = done.objectStore(STORE);
          if (replace) store.clear();
          for (const [key, value] of changes) {
            if (value === null) store.delete(key);
            else store.put(value, key);
          }
        } catch {
          // A value the store refused: save none of them
          resolve(false);
          try {
            done.abort();
          } catch {
            // Ended already
          }
        }
      });
    },
  };
}
