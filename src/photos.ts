/**
 * The photos of the sights the player has been to (docs/gallery.md), by the landmark's id. They are too large for localStorage,
 * so they are in IndexedDB where that is allowed, and last as long as the page where it is not.
 */
const NAME = 'crater';
const STORE = 'photos';

const settled = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export class Photos {
  /** An address in the page for each photo that was taken or asked for since it was loaded. */
  private readonly urls = new Map<string, string>();
  private database: Promise<IDBDatabase> | null = null;

  /** `factory` is a function because in a sandboxed frame even reaching for indexedDB may throw. */
  constructor(private readonly factory: () => IDBFactory = () => indexedDB) {}

  async keep(id: string, photo: Blob): Promise<void> {
    this.urls.set(id, URL.createObjectURL(photo));
    await this.run('readwrite', (store) => store.put(photo, id));
  }

  /** Where the photo is to be had, or null if there is none. */
  async url(id: string): Promise<string | null> {
    if (!this.urls.has(id)) {
      const photo = await this.run<Blob | undefined>('readonly', (store) => store.get(id));
      if (photo && !this.urls.has(id)) this.urls.set(id, URL.createObjectURL(photo));
    }
    return this.urls.get(id) ?? null;
  }

  async clear(): Promise<void> {
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
    await this.run('readwrite', (store) => store.clear());
  }

  /** Does something with what is stored. Undefined where nothing can be. */
  private async run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    try {
      const database = await this.connected();
      return await settled(act(database.transaction(STORE, mode).objectStore(STORE)));
    } catch {
      return undefined; // a private window, a sandbox or a full disk
    }
  }

  /** The open database. One that would not open, or that the browser closed since, is opened anew when next asked for. */
  private connected(): Promise<IDBDatabase> {
    const forget = (): void => void (this.database = null);
    this.database ??= this.open().then(
      (database) => {
        database.onclose = forget;
        return database;
      },
      (error) => {
        forget();
        throw error;
      },
    );
    return this.database;
  }

  private async open(): Promise<IDBDatabase> {
    const request = this.factory().open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    return settled(request);
  }
}
