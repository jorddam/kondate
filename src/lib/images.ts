// Recipe pictures. A recipe's `image` is either a web address, or "repo:img/<file>": a picture kept in the private
// data repository (the photos that came with cookbook recipes). A page cannot show those with a plain link, because the
// repository is private, so they are fetched once with the sync token and kept on this device.
// A preview build has the same files beside the page and simply links to them.
import { kvGet, kvPut } from './db'
import { syncConfig } from './syncer.svelte'

const PREFIX = 'repo:'
export const isRepo = (src: string) => src.startsWith(PREFIX)
const SAFE = /^img\/[\w.-]+\.(jpg|jpeg|png|webp)$/        // only ever a picture file inside img/

const urls = new Map<string, Promise<string>>()            // one object address per picture for as long as the page is open
let running = 0
const waiting: (() => void)[] = []
async function turn<T>(job: () => Promise<T>): Promise<T> {   // a few at a time, so a first visit does not send hundreds of requests at once
  if (running >= 4) await new Promise<void>(r => waiting.push(r))
  running++
  try { return await job() } finally { running--; waiting.shift()?.() }
}

// A preview build carries the pictures as a few large pack files beside the page (hundreds of separate files are slow to
// publish): img/index.json says which pack holds each picture and where. A pack is JPEG files end to end, named .jpg only because the preview host goes by content.
let packIndex: Promise<Record<string, [number, number, number]>> | null = null
const packs = new Map<number, Promise<ArrayBuffer>>()
async function fromPack(path: string): Promise<string> {
  const base = import.meta.env.BASE_URL
  packIndex ??= fetch(base + 'img/index.json').then(r => { if (!r.ok) throw new Error('no pictures here'); return r.json() })
  const at = (await packIndex)[path]
  if (!at) throw new Error('No such picture')
  let pack = packs.get(at[0])
  if (!pack) { pack = fetch(`${base}img/pack-${at[0]}.jpg`).then(r => { if (!r.ok) throw new Error('pack missing'); return r.arrayBuffer() }); packs.set(at[0], pack) }
  return URL.createObjectURL(new Blob([(await pack).slice(at[1], at[1] + at[2])], { type: 'image/jpeg' }))
}

async function load(path: string): Promise<string> {
  if (import.meta.env.BASE_URL === './') return fromPack(path)
  try { const kept = await kvGet<Blob>('img:' + path); if (kept) return URL.createObjectURL(kept) } catch { /* fetch it instead */ }
  const cfg = syncConfig()
  if (!cfg) throw new Error('Pictures arrive once sync is on.')
  const blob = await turn(async () => {
    const res = await fetch(`https://api.github.com/repos/${cfg.repo}/contents/${path}`, { headers: {
      Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' } })
    if (!res.ok) throw new Error('GitHub answered ' + res.status)
    return new Blob([await res.arrayBuffer()], { type: 'image/jpeg' })
  })
  try { await kvPut('img:' + path, blob) } catch { /* shown now, fetched again next time */ }
  return URL.createObjectURL(blob)
}

/** The address to put in an <img> for a recipe's picture. Rejects when the picture cannot be had on this device yet. */
export function pictureUrl(src: string): Promise<string> {
  if (!isRepo(src)) return Promise.resolve(src)
  const path = src.slice(PREFIX.length)
  if (!SAFE.test(path)) return Promise.reject(new Error('Not a picture path'))
  let p = urls.get(path)
  if (!p) { p = load(path); urls.set(path, p); p.catch(() => urls.delete(path)) }   // a failure is tried again later (sync may be on by then)
  return p
}
