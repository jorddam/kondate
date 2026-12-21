// Runs sync for the app: when to send, when to check, and what Settings shows about it.
import { Sync, SyncError, type SyncConfig, type SyncState } from './sync'
import * as store from './store.svelte'

export const DEFAULT_REPO = 'jorddam/kondate-data'
const KEY = 'kondate.sync', STATE = 'kondate.syncState'
export const syncStatus = $state({ on: false, borrowed: false, busy: false, at: 0, error: '', repo: '' })
let engine: Sync | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let again = false

const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }
function config(): (SyncConfig & { borrowed?: boolean }) | null {
  const own = read(KEY)
  if (own?.token && own?.repo) return own
  return null
}
/** The repository and token sync uses, for the other thing that reads the repository: recipe pictures. */
export const syncConfig = (): SyncConfig | null => config()
function make(cfg: SyncConfig): Sync {
  return new Sync(cfg, {
    device: store.device(), outbox: store.outbox, sent: store.sent, receive: store.receive, receiveEntities: store.receiveEntities,
    loadState: (): SyncState => ({ cursors: {}, ...(read(STATE) || {}) }),
    saveState: s => { try { localStorage.setItem(STATE, JSON.stringify(s)) } catch { /* the next sync simply re-reads */ } },
  })
}

export async function syncNow(): Promise<void> {
  if (!engine) return
  if (syncStatus.busy) { again = true; return }
  syncStatus.busy = true
  try { await engine.run(); syncStatus.at = Date.now(); syncStatus.error = '' }
  catch (e) {
    const err = e instanceof SyncError ? e : new SyncError(String((e as Error)?.message || e))
    syncStatus.error = err.message
  } finally {
    syncStatus.busy = false
    if (again) { again = false; void syncNow() }
  }
}

export function startSync(): void {
  const cfg = config()
  if (cfg) { engine = make(cfg); syncStatus.on = true; syncStatus.borrowed = !!cfg.borrowed; syncStatus.repo = cfg.repo; void syncNow() }
  store.onLocalChange(() => { if (engine) { clearTimeout(timer); timer = setTimeout(() => void syncNow(), 3000) } })
  setInterval(() => { if (document.visibilityState === 'visible') void syncNow() }, 30000)
  // on coming back: catch up at once. On leaving: send what is waiting before the system pauses the app.
  document.addEventListener('visibilitychange', () => { clearTimeout(timer); void syncNow() })
  addEventListener('online', () => void syncNow())
}

/** Tries the token against the repository, and keeps it only if that works. Returns an error message, or '' on success. */
export async function connect(repo: string, token: string): Promise<string> {
  const cfg = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, ''), token: token.trim() }
  if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo)) return 'The repository should look like owner/name.'
  if (!cfg.token) return 'Paste the token first.'
  try { localStorage.removeItem(STATE) } catch { /* nothing to clear */ }
  const trial = make(cfg)
  try { await trial.pull() } catch (e) { return e instanceof SyncError ? e.message : String(e) }
  try { localStorage.setItem(KEY, JSON.stringify(cfg)) } catch { return 'This browser would not save the token.' }
  engine = trial; syncStatus.on = true; syncStatus.borrowed = false; syncStatus.repo = cfg.repo; syncStatus.error = ''; syncStatus.at = Date.now()
  void syncNow()
  return ''
}
export function disconnect(): void {
  try { localStorage.removeItem(KEY); localStorage.removeItem(STATE) } catch { /* nothing to clear */ }
  engine = null; syncStatus.on = false; syncStatus.error = ''
}
