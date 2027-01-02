/*
 * Offline study (owner decision 1/2): only on a device where the student turned it on, only
 * summaries and question sets (no original files, recordings or chat), wiped on sign-out, when
 * another account signs in here, and after 30 days without use.
 *
 * public/offline-study.js reads the same database without the app, so the names and the record
 * shape below are a contract with that file: change both together.
 */

export const OFFLINE_DB = "arch-offline";
const STORE = "items";
const DB_VERSION = 1;
/** Which account turned offline saving on here. Saving needs it to match the signed-in one. */
export const OFFLINE_OWNER_KEY = "arch.offline.owner";
/** Last time the app or the offline page was opened here (ms). */
export const OFFLINE_SEEN_KEY = "arch.offline.seen";
export const OFFLINE_MAX_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
/** Per kind, the least recently opened go first once this many are kept. */
export const OFFLINE_MAX_ITEMS = 40;

/** A summary as plain blocks: no HTML is stored, so nothing stored can run as markup. */
export type OfflineBlock =
  | { t: "h" | "p" | "li" | "quote" | "code"; x: string }
  | { t: "table"; rows: string[][] };

export interface OfflineQuestion {
  id: number;
  stem: string;
  passage?: string | null;
  choices?: { key: string; text: string }[] | null;
  answer: string;
  explanation: string;
}

interface OfflineBase {
  key: string;
  ownerId: string;
  id: string;
  title: string;
  course: string | null;
  savedAt: number;
  openedAt: number;
}
export type OfflineItem =
  | (OfflineBase & { kind: "summary"; blocks: OfflineBlock[] })
  | (OfflineBase & { kind: "quiz"; questions: OfflineQuestion[] });

/** An item as given to putOfflineItem: the key is made from kind and id. */
export type NewOfflineItem = OfflineItem extends infer T
  ? T extends OfflineItem
    ? Omit<T, "key">
    : never
  : never;

function available(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function listOfflineItems(): Promise<OfflineItem[]> {
  if (!available()) return [];
  return ((await withStore("readonly", (store) => store.getAll())) ?? []) as OfflineItem[];
}

/** Saves one item, then keeps only this account's items and the newest of each kind. */
export async function putOfflineItem(item: NewOfflineItem): Promise<void> {
  if (!available()) return;
  const key = `${item.kind}:${item.id}`;
  await withStore("readwrite", (store) => store.put({ ...item, key }));
  const all = await listOfflineItems();
  const drop = all
    .filter((other) => other.ownerId !== item.ownerId)
    .concat(
      (["summary", "quiz"] as const).flatMap((kind) =>
        all
          .filter((other) => other.ownerId === item.ownerId && other.kind === kind)
          .sort((a, b) => b.openedAt - a.openedAt)
          .slice(OFFLINE_MAX_ITEMS),
      ),
    );
  if (drop.length === 0) return;
  await withStore("readwrite", (store) => {
    for (const other of drop) store.delete(other.key);
    return undefined;
  });
}

/** Deletes every saved summary and question set on this device. Never throws. */
export function deleteOfflineData(): Promise<void> {
  if (!available()) return Promise.resolve();
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(OFFLINE_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    // Another tab holds it open: the delete finishes when that tab lets go.
    request.onblocked = () => resolve();
  });
}
