import { request, SessionError, wait, type Account, type Grant } from "./browser";
import { backoff, transient } from "./recovery";

// The encrypted record alone cannot authenticate a request. The independent
// HttpOnly cookie is checked by the server on every use. No email, device code,
// provider tokens, messages or canvas data are written as browser-readable fields.
const name = "design-void-login";
const storeName = "grants";
const key = "current";

async function storage(value?: Grant | null): Promise<Grant | null | undefined> {
  let db: IDBDatabase | undefined;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open(name, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(storeName);
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = opening.onblocked = () => reject(new Error("Storage unavailable"));
    });
    const tx = db.transaction(storeName, value === undefined ? "readonly" : "readwrite");
    const store = tx.objectStore(storeName);
    const op =
      value === undefined
        ? store.get(key)
        : value === null
          ? store.delete(key)
          : store.put({ ticket: value.ticket, expires: value.expires, end: value.end }, key);
    return await new Promise<Grant | null>((resolve, reject) => {
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        const saved = op.result;
        resolve(
          saved &&
            typeof saved.ticket === "string" &&
            Number.isFinite(saved.expires) &&
            Number.isFinite(saved.end)
            ? saved
            : null,
        );
      };
    });
  } catch {
    // Private browsers can deny storage. The active tab still works in memory.
    return undefined;
  } finally {
    db?.close();
  }
}

// Serialize rotation across tabs. A stale refresh or in-flight model lookup
// must not overwrite a newer grant or bring a signed-out account back.
async function locked<T>(work: () => Promise<T>) {
  let locks: LockManager | undefined;
  try {
    locks = navigator.locks;
  } catch {
    // Browser privacy settings can disable access to Web Locks.
    return work();
  }
  return locks ? locks.request(name, work) : work();
}

function sameLogin(a: Grant, b: Grant) {
  return a.ticket.slice(0, 44) === b.ticket.slice(0, 44);
}

export function remember(next: Grant, previous?: string) {
  return locked(async () => {
    if (previous && (await storage())?.ticket !== previous) return;
    await storage(next);
  });
}

export function forgetLogin(session: Grant, explicit = false) {
  return locked(async () => {
    const saved = await storage();
    if (saved && sameLogin(saved, session) && (explicit || saved.expires <= session.expires)) {
      await storage(null);
      return saved.ticket;
    }
    return session.ticket;
  });
}

export function resumeLogin(signal: AbortSignal) {
  return locked(async () => {
    const saved = await storage();
    if (!saved) return null;
    if (saved.end <= Date.now()) {
      await storage(null);
      return null;
    }
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        return await request<Account>("restore", { ticket: saved.ticket });
      } catch (error) {
        if (!(error instanceof SessionError)) throw error;
        if (error.status === 401) {
          await storage(null);
          return null;
        }
        if (!transient.has(error.status) || attempt >= 2) throw error;
        await wait(backoff(attempt + 1, 0), signal);
      }
    }
  });
}

export function renewLogin(session: Grant) {
  return locked(async () => {
    const saved = await storage();
    if (saved && !sameLogin(session, saved))
      throw new SessionError("Your account changed. Reconnect to continue.", 401);
    if (saved && saved.expires > session.expires && saved.expires > Date.now() + 60_000)
      return saved;
    const grant = await request<Grant>("renew", { ticket: saved?.ticket ?? session.ticket });
    if (saved) await storage(grant);
    return grant;
  });
}
