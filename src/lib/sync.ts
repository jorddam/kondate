// Sync through the private data repository, using GitHub's API straight from the browser.
//   push  this device's unsent change records go up as one new file in ops/<device>/. A device only ever writes
//         new files in its own folder, so two devices can never overwrite each other.
//   pull  one request lists the repository; files from other devices that are newer than the last one seen are
//         fetched and applied. When nothing changed, GitHub answers "not modified" and the check costs nothing.
import type { Entity, Op } from './types'

export interface SyncConfig { repo: string; token: string }
export interface SyncState { etag?: string; snapshot?: string; cursors: Record<string, string> }
export interface SyncHost {
  device: string
  outbox(): Promise<Op[]>
  sent(ids: string[]): Promise<void>
  receive(ops: Op[]): Promise<void>
  receiveEntities(list: Entity[]): Promise<void>
  loadState(): SyncState
  saveState(s: SyncState): void
}
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>
export class SyncError extends Error { constructor(message: string, readonly status = 0) { super(message) } }

const b64 = (text: string) => { const b = new TextEncoder().encode(text); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) }
const FILE = /^ops\/([^/]+)\/([^/]+)\.json$/

export class Sync {
  constructor(private cfg: SyncConfig, private host: SyncHost, private http: Fetch = (u, i) => fetch(u, i)) {}

  private async api(path: string, init: RequestInit = {}, raw = false): Promise<Response> {
    let res: Response
    try {
      res = await this.http(`https://api.github.com/repos/${this.cfg.repo}/${path}`, { cache: 'no-store', ...init, headers: {
        Authorization: `Bearer ${this.cfg.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
        ...(init.headers as Record<string, string> | undefined) } })
    } catch { throw new SyncError('No connection to GitHub.') }
    if (res.status === 401) throw new SyncError('GitHub did not accept the token. It may have expired.', 401)
    if (res.status === 403 || res.status === 404) throw new SyncError(res.status === 404 ? 'The token cannot see the data repository.' : 'The token is not allowed to do this, or GitHub is limiting requests.', res.status)
    return res
  }

  /** Sends the waiting change records. Returns how many went. */
  async push(): Promise<number> {
    const ops = (await this.host.outbox()).sort((a, b) => (a.id < b.id ? -1 : 1))
    if (!ops.length) return 0
    const name = ops[ops.length - 1].id      // stamps only grow, so each file sorts after the device's earlier ones
    const res = await this.api(`contents/ops/${this.host.device}/${name}.json`, { method: 'PUT', body: JSON.stringify({
      message: `${ops.length} change${ops.length === 1 ? '' : 's'} from ${this.host.device}`, content: b64(JSON.stringify({ v: 1, device: this.host.device, ops })) }) })
    // 422 = the file is already there: an earlier try got through and only its answer was lost
    if (!res.ok && res.status !== 422) throw new SyncError('GitHub answered ' + res.status + ' when saving changes.', res.status)
    await this.host.sent(ops.map(o => o.id))
    return ops.length
  }

  /** Takes in what other devices sent. Returns how many files were read. */
  async pull(): Promise<number> {
    const state = this.host.loadState()
    const res = await this.api('git/trees/main?recursive=1', state.etag ? { headers: { 'If-None-Match': state.etag } } : {})
    if (res.status === 304) return 0
    if (!res.ok) throw new SyncError('GitHub answered ' + res.status + ' when checking for changes.', res.status)
    const tree = (await res.json()).tree as { path: string; type: string; sha: string }[]
    const blob = async (sha: string) => { const r = await this.api('git/blobs/' + sha, {}, true); if (!r.ok) throw new SyncError('GitHub answered ' + r.status + ' when reading changes.', r.status); return JSON.parse(await r.text()) }

    // the snapshot holds everything folded out of old change files; whenever it changes, take it in whole
    const snap = tree.find(t => t.path === 'snapshot.json')
    if (snap && snap.sha !== state.snapshot) { await this.host.receiveEntities((await blob(snap.sha)).entities || []); state.snapshot = snap.sha; this.host.saveState(state) }

    const files = tree.map(t => ({ m: FILE.exec(t.path), sha: t.sha })).filter(f => f.m && f.m[1] !== this.host.device && f.m[2] > (state.cursors[f.m[1]] || ''))
      .map(f => ({ dev: f.m![1], name: f.m![2], sha: f.sha })).sort((a, b) => (a.name < b.name ? -1 : 1))
    for (const f of files) {
      await this.host.receive((await blob(f.sha)).ops || [])
      state.cursors[f.dev] = f.name
      this.host.saveState(state)             // saved file by file: an interrupted pull picks up where it stopped
    }
    state.etag = res.headers.get('etag') || undefined
    this.host.saveState(state)
    return files.length
  }

  async run(): Promise<{ sent: number; read: number }> { const sent = await this.push(); return { sent, read: await this.pull() } }
}
