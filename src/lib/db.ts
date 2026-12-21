// The on-device database. Records and the change log are written together, so one can never be saved without the other.
// The database is named "kondate": Gyokan, Kikitori and Dandori share this site's storage and keep their own names.
import type { Entity, Op } from './types'

const NAME = 'kondate', VERSION = 1
let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  return opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('entities')) db.createObjectStore('entities', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('ops')) db.createObjectStore('ops', { keyPath: 'id' })   // every change, kept for sync
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('The database is open in another tab that needs reloading.'))
  })
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error ?? new Error('Write was cancelled'))
})
const all = <T>(store: IDBObjectStore) => new Promise<T[]>((resolve, reject) => {
  const r = store.getAll(); r.onsuccess = () => resolve(r.result as T[]); r.onerror = () => reject(r.error)
})

export async function loadEntities(): Promise<Entity[]> {
  const db = await open()
  return all<Entity>(db.transaction('entities').objectStore('entities'))
}
export async function loadOps(): Promise<Op[]> {
  const db = await open()
  return all<Op>(db.transaction('ops').objectStore('ops'))
}
export async function save(entities: Entity[], ops: Op[]): Promise<void> {
  const db = await open(), tx = db.transaction(['entities', 'ops'], 'readwrite')
  // plain copies: the records in memory may be wrapped by the screen layer, and the database cannot store those wrappers
  for (const e of entities) tx.objectStore('entities').put(JSON.parse(JSON.stringify(e)))
  for (const o of ops) tx.objectStore('ops').put(JSON.parse(JSON.stringify(o)))
  return done(tx)
}
export async function replaceAll(entities: Entity[], ops: Op[]): Promise<void> {
  const db = await open(), tx = db.transaction(['entities', 'ops'], 'readwrite')
  tx.objectStore('entities').clear(); tx.objectStore('ops').clear()
  for (const e of entities) tx.objectStore('entities').put(e)
  for (const o of ops) tx.objectStore('ops').put(o)
  return done(tx)
}
export async function deleteOps(ids: string[]): Promise<void> {
  const db = await open(), tx = db.transaction('ops', 'readwrite')
  for (const id of ids) tx.objectStore('ops').delete(id)
  return done(tx)
}

// Small things kept beside the records: recipe pictures fetched from the data repository, by their path.
export async function kvGet<T>(k: string): Promise<T | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => resolve(r.result?.v as T | undefined); r.onerror = () => reject(r.error) })
}
export async function kvPut(k: string, v: unknown): Promise<void> {
  const db = await open(), tx = db.transaction('kv', 'readwrite')
  tx.objectStore('kv').put({ k, v })
  return done(tx)
}
