// Everything the screens show comes from here, and every edit goes through `commit`, which turns it into change
// records, applies them, saves them, and remembers how to undo them. Sync sends and receives the same records.
import type { Change, Entity, Id, Op, PantryItem, Plan, PlanIndex, PlanSet, Recipe, ShopList, Stock, Store } from './types'
import { STORES_ID } from './types'
import { INDEX_ID, OPEN_LIST } from './types'
import { keyOf, usedFrom } from './shopping'
import { applyOp, applyOps, blank, mergeEntity } from './merge'
import { Clock } from './hlc'
import * as db from './db'

const ents = new Map<Id, Entity>()
let clock = new Clock('boot')
let dev = 'boot'
let memoryOps: Op[] = []            // the outbox when the browser gives the app no storage
let rev = $state(0)
export const status = $state({ ready: false, memoryOnly: false, error: '', seeded: 0 })
export const undoState = $state<{ current: { label: string; back: Change[] } | null }>({ current: null })
const listeners: (() => void)[] = []

export interface Snapshot {
  recipes: Recipe[]                   // not deleted
  deleted: Recipe[]
  byId: Map<Id, Recipe>               // deleted ones included, so a recipe opened from Recently deleted still shows
  tags: { name: string; count: number }[]
  index: PlanIndex | null             // null until sync has brought the planning themes
  plans: Plan[]                       // newest first
  pantry: PantryItem[]                // by name
  lists: Map<Id, ShopList>            // by the list's own id: 'l-' + the plan's id, or OPEN_LIST
  stores: Record<string, Store>       // where each thing is bought, when it is not Walmart
}
let cache: { rev: number; snap: Snapshot } | null = null
export function data(): Snapshot {
  const at = rev                      // reading it is what makes the screens redraw after a change
  if (cache && cache.rev === at) return cache.snap
  const recipes: Recipe[] = [], deleted: Recipe[] = [], byId = new Map<Id, Recipe>(), counts = new Map<string, number>()
  const plans: Plan[] = [], pantry: PantryItem[] = [], lists = new Map<Id, ShopList>(); let index: PlanIndex | null = null; let stores: Record<string, Store> = {}
  for (const e of ents.values()) {
    if (e.type === 'plan') { if (!e.deleted) plans.push(e); continue }
    if (e.type === 'pantry') { if (!e.deleted) pantry.push(e); continue }
    if (e.type === 'list') { if (!e.deleted) lists.set(e.id, e); continue }
    if (e.type === 'stores') { if (!e.deleted && e.id === STORES_ID) stores = e.where ?? {}; continue }
    if (e.type === 'index') { if (e.id === INDEX_ID && !e.deleted && e.themes.length) index = e; continue }
    byId.set(e.id, e)
    if (e.deleted) { deleted.push(e); continue }
    recipes.push(e)
    for (const t of e.tags) counts.set(t, (counts.get(t) || 0) + 1)
  }
  const tags = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
  plans.sort((a, b) => b.createdAt - a.createdAt)
  pantry.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
  cache = { rev: at, snap: { recipes, deleted, byId, tags, index, plans, pantry, lists, stores } }
  return cache.snap
}

export const device = () => dev
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const newId = () => 'r-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)
const rec = (k: Id): Recipe | undefined => { const e = ents.get(k); return e?.type === 'recipe' ? e : undefined }
const observe = (e: Entity) => { for (const s of Object.values(e._t || {})) clock.observe(s) }

async function persist(entities: Entity[], ops: Op[]): Promise<void> {
  if (status.memoryOnly) { memoryOps.push(...ops); return }
  try { await db.save(entities, ops) } catch (e) { memoryOps.push(...ops); status.error = 'This change could not be saved on this device: ' + String((e as Error)?.message || e) }
}

export async function init(base: string): Promise<void> {
  try { dev = localStorage.getItem('kondate.device') || '' } catch { dev = '' }
  if (!dev) { dev = 'd' + Math.random().toString(36).slice(2, 8); try { localStorage.setItem('kondate.device', dev) } catch { /* a new name next time is harmless */ } }
  clock = new Clock(dev)
  try { for (const e of await db.loadEntities()) { ents.set(e.id, e); observe(e) } } catch { status.memoryOnly = true }
  // A preview build ships its recipes beside the page. The published site has no such file: recipes arrive by sync.
  // A preview (base './') reads it on every start, so recipes Claude adds later reach a preview that was opened before.
  if (!ents.size || !ents.has(INDEX_ID) || import.meta.env.BASE_URL === './') {
    try { const r = await fetch(base + 'seed.json'); if (r.ok) { const list = (await r.json()).entities || []; await receiveEntities(list); status.seeded = list.length } } catch { /* no seed: start empty */ }
  }
  status.ready = true; rev++
}

async function commit(changes: Change[], label = ''): Promise<void> {
  if (!changes.length) return
  const ops: Op[] = [], back: Change[] = [], touched = new Map<Id, Entity>()
  for (const c of changes) {
    const cur = ents.get(c.k) as unknown as Record<string, unknown> | undefined
    const undo: Record<string, unknown> = {}
    if (!cur) undo.deleted = true                       // undoing a new recipe removes it again
    else for (const f of Object.keys(c.f)) undo[f] = cur[f]
    back.push({ e: c.e, k: c.k, f: undo })
    const op: Op = { id: clock.next(), ...c }
    const after = applyOp(ents.get(c.k), op)
    ents.set(c.k, after); touched.set(c.k, after); ops.push(op)
  }
  rev++
  undoState.current = label ? { label, back: back.reverse() } : null
  await persist([...touched.values()], ops)
  for (const l of listeners) l()
}
export function undo(): void { const u = undoState.current; if (u) void commit(u.back) }
export function dismissUndo(): void { undoState.current = null }

// ---- what the screens can do ----
export function saveRecipe(id: Id | null, fields: Partial<Recipe>): Id {
  const k = id ?? newId()
  const { id: _i, type: _ty, _t: _s, ...rest } = id ? {} as Recipe : blank('recipe', k) as Recipe
  void commit([{ e: 'recipe', k, f: id ? fields : { ...rest, ...fields, createdAt: Date.now() } }])
  return k
}
const plural = (n: number, did: string) => n === 1 ? `Recipe ${did}` : `${n} recipes ${did}`
export function removeRecipes(ids: Id[]): void { void commit(ids.map(k => ({ e: 'recipe' as const, k, f: { deleted: true } })), plural(ids.length, 'deleted')) }
export function restoreRecipes(ids: Id[]): void { void commit(ids.map(k => ({ e: 'recipe' as const, k, f: { deleted: false } })), plural(ids.length, 'restored')) }
export function setFavorite(ids: Id[], on: boolean): void { void commit(ids.filter(k => rec(k) && rec(k)!.favorite !== on).map(k => ({ e: 'recipe' as const, k, f: { favorite: on } }))) }
export function setRating(id: Id, rating: number): void { void commit([{ e: 'recipe', k: id, f: { rating } }]) }
export function markCooked(id: Id): void {
  const r = rec(id); if (!r) return
  void commit([{ e: 'recipe', k: id, f: { cookCount: r.cookCount + 1, lastCooked: today() } }], 'Marked as cooked today')
}
/** Adds or removes one tag on many recipes. Returns how many changed. */
export function tagRecipes(ids: Id[], tag: string, add: boolean): number {
  const name = tag.trim(); if (!name) return 0
  const changes: Change[] = []
  for (const k of ids) {
    const r = rec(k); if (!r) continue
    const has = r.tags.includes(name)
    if (add && !has) changes.push({ e: 'recipe', k, f: { tags: [...r.tags, name] } })
    if (!add && has) changes.push({ e: 'recipe', k, f: { tags: r.tags.filter(t => t !== name) } })
  }
  void commit(changes, changes.length ? `${add ? 'Tagged' : 'Untagged'} ${changes.length} recipe${changes.length === 1 ? '' : 's'}` : '')
  return changes.length
}
/** Renames a tag everywhere; renaming onto an existing tag merges the two. An empty new name removes the tag. */
export function renameTag(from: string, to: string): number {
  const name = to.trim(), changes: Change[] = []
  for (const r of ents.values()) {
    if (r.type !== 'recipe' || r.deleted || !r.tags.includes(from)) continue
    const tags = r.tags.flatMap(t => t !== from ? [t] : name && !r.tags.includes(name) ? [name] : [])
    changes.push({ e: 'recipe', k: r.id, f: { tags } })
  }
  void commit(changes, changes.length ? (name ? `Renamed on ${changes.length} recipes` : `Removed from ${changes.length} recipes`) : '')
  return changes.length
}

// ---- the week's dinners ----
const plan = (k: Id): Plan | undefined => { const e = ents.get(k); return e?.type === 'plan' ? e : undefined }
/** Saves the set the cook picked as the current plan. */
export function choosePlan(set: PlanSet, offered: PlanSet[]): Id {
  const k = 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
  void commit([{ e: 'plan', k, f: { deleted: false, createdAt: Date.now(), theme: set.theme, name: set.name, meals: [...set.recipes], cooked: [], offered, done: false } }])
  return k
}
export function swapMeal(id: Id, from: Id, to: Id): void {
  const p = plan(id); if (!p || !p.meals.includes(from) || p.meals.includes(to)) return
  void commit([{ e: 'plan', k: id, f: { meals: p.meals.map(m => m === from ? to : m), cooked: p.cooked.filter(c => c !== from) } }], 'Dinner swapped')
}
/** Ticks a dinner as cooked, which also counts on the recipe itself; unticking only clears the tick. */
export function cookMeal(id: Id, recipe: Id): void {
  const p = plan(id), r = rec(recipe); if (!p) return
  if (p.cooked.includes(recipe)) { void commit([{ e: 'plan', k: id, f: { cooked: p.cooked.filter(c => c !== recipe) } }]); return }
  const changes: Change[] = [{ e: 'plan', k: id, f: { cooked: [...p.cooked, recipe] } }]
  if (r) changes.push({ e: 'recipe', k: recipe, f: { cookCount: r.cookCount + 1, lastCooked: today() } })
  void commit(changes, 'Marked as cooked today')
}
/** The cook's say on a recipe the dinners call for: another recipe's id to make instead, the usual one, or '' for not making it. */
export function setSub(id: Id, key: Id, value: Id | ''): void {
  const p = plan(id); if (!p) return
  void commit([{ e: 'plan', k: id, f: { subs: { ...(p.subs ?? {}), [key]: value } } }])
}
export function finishPlan(id: Id): void { void commit([{ e: 'plan', k: id, f: { done: true } }], 'Week finished') }
export function dropPlan(id: Id): void { void commit([{ e: 'plan', k: id, f: { deleted: true } }], 'Plan removed') }

// ---- pantry and shopping list ----
/** True when cooking this recipe may have used something the pantry holds: the views then ask what is low. */
export function usesPantry(id: Id): boolean { const r = rec(id); return !!r && usedFrom(r, data().pantry).length > 0 }
/** Adds something to the pantry. Adding what is already there (even spelled a little differently) changes nothing. Returns false then. */
export function addPantry(name: string): boolean {
  const n = name.trim().replace(/\s+/g, ' '), key = keyOf(n); if (!key) return false
  const k = 'k-' + key.replace(/\s+/g, '-'), cur = ents.get(k)
  if (cur && !cur.deleted) return false
  void commit([{ e: 'pantry', k, f: { deleted: false, name: n, out: false, createdAt: Date.now() } }])
  return true
}
/** Things just bought that belong in the pantry: new ones are added, ones that had run low or out are back in stock. Returns the new ones, for the screen that lets him take one back out. */
export function stockPantry(names: string[]): { id: Id; name: string }[] {
  const made: { id: Id; name: string }[] = [], changes: Change[] = [], now = Date.now()
  for (const raw of names) {
    const n = raw.trim().replace(/\s+/g, ' '), key = keyOf(n); if (!key) continue
    const k = 'k-' + key.replace(/\s+/g, '-'), cur = ents.get(k), old = cur?.type === 'pantry' && !cur.deleted ? cur : null
    if (made.some(m => m.id === k)) continue
    if (!old) { changes.push({ e: 'pantry', k, f: { deleted: false, name: n, out: false, low: false, createdAt: now } }); made.push({ id: k, name: n }) }
    else if (old.out || old.low) changes.push({ e: 'pantry', k, f: { out: false, low: false } })
  }
  if (changes.length) void commit(changes)
  return made
}
/** In stock, running low or run out. Low still counts as in stock; the shopping list only asks about it. */
export function setStock(id: Id, s: Stock): void { void commit([{ e: 'pantry', k: id, f: { out: s === 'out', low: s === 'low' } }]) }
export function setOut(id: Id, out: boolean): void { setStock(id, out ? 'out' : 'in') }
export function removePantry(id: Id): void { void commit([{ e: 'pantry', k: id, f: { deleted: true } }], 'Removed from the pantry') }
export const listId = (plan: Id | null) => plan ? 'l-' + plan : OPEN_LIST
/** Changes the decisions kept for a shopping list: pass the fields that change. */
export function editList(plan: Id | null, fields: Partial<Pick<ShopList, 'have' | 'need' | 'extra' | 'got'>>, label = ''): void {
  const k = listId(plan)
  void commit([{ e: 'list', k, f: { ...(ents.has(k) ? {} : { deleted: false, plan }), ...fields, updatedAt: Date.now() } }], label)
}
/** Ticks rows as bought, or unticks them. Buying a pantry item that had run out or run low puts it back in stock;
 *  what the pantry said before is kept on the list (`was`), so unticking a slip of the finger puts that back too. */
export function tickGot(plan: Id | null, rows: { key: string; pantry: Id | null }[], on: boolean): void {
  const k = listId(plan), cur = ents.get(k), list = cur?.type === 'list' && !cur.deleted ? cur : null
  const got = new Set(list?.got ?? []), was = { ...(list?.was ?? {}) }, changes: Change[] = []
  for (const r of rows) {
    const p = r.pantry ? ents.get(r.pantry) : undefined, item = p?.type === 'pantry' && !p.deleted ? p : null
    if (on) {
      got.add(r.key)
      if (item && (item.out || item.low)) { was[r.key] = item.out ? 'out' : 'low'; changes.push({ e: 'pantry', k: item.id, f: { out: false, low: false } }) }
    } else {
      got.delete(r.key)
      if (was[r.key] && item && !item.out && !item.low) changes.push({ e: 'pantry', k: item.id, f: { out: was[r.key] === 'out', low: was[r.key] === 'low' } })
      delete was[r.key]
    }
  }
  changes.push({ e: 'list', k, f: { ...(ents.has(k) ? {} : { deleted: false, plan }), got: [...got], was, updatedAt: Date.now() } })
  void commit(changes)
}

/** Remembers where a thing is bought. Walmart is the usual store, so choosing it forgets the entry. */
export function setStore(key: string, store: Store): void {
  const e = ents.get(STORES_ID), where = { ...(e?.type === 'stores' ? e.where : {}) }
  if (store === 'walmart') delete where[key]; else where[key] = store
  void commit([{ e: 'stores', k: STORES_ID, f: { deleted: false, where, updatedAt: Date.now() } }])
}

// ---- backup ----
export function exportBackup(): string { return JSON.stringify({ v: 1, app: 'kondate', savedAt: new Date().toISOString(), entities: [...ents.values()] }) }
/** Takes in a backup or snapshot file: adds what is missing and updates what the file has newer. Nothing is removed. */
export async function importBackup(text: string): Promise<number> {
  const j = JSON.parse(text)
  const list = (Array.isArray(j) ? j : j.entities) as Entity[] | undefined
  if (!Array.isArray(list) || list.some(e => !e || typeof e.id !== 'string' || !['recipe', 'plan', 'index', 'pantry', 'list', 'stores'].includes(e.type))) throw new Error('That file is not a Kondate backup.')
  await receiveEntities(list)
  return list.length
}

// ---- what sync needs ----
export async function outbox(): Promise<Op[]> { if (status.memoryOnly) return [...memoryOps]; try { return [...await db.loadOps(), ...memoryOps] } catch { return [...memoryOps] } }
export async function sent(ids: string[]): Promise<void> {
  const gone = new Set(ids); memoryOps = memoryOps.filter(o => !gone.has(o.id))
  if (!status.memoryOnly) try { await db.deleteOps(ids) } catch { /* they are sent again next time, which is harmless */ }
}
export async function receive(ops: Op[]): Promise<void> {
  for (const o of ops) clock.observe(o.id)
  const touched = applyOps(ents, ops)
  if (!touched.size) return
  rev++
  if (!status.memoryOnly) try { await db.save([...touched].map(k => ents.get(k)!), []) } catch { /* still in memory; the next sync brings them again */ }
}
export async function receiveEntities(list: Entity[]): Promise<void> {
  const changed: Entity[] = []
  for (const r of list) {
    const before = ents.get(r.id), after = mergeEntity(before, { ...blank(r.type || 'recipe', r.id), ...r } as Entity)
    observe(r)
    if (after !== before) { ents.set(r.id, after); changed.push(after) }
  }
  if (!changed.length) return
  rev++
  if (!status.memoryOnly) try { await db.save(changed, []) } catch { status.memoryOnly = true }
}
export function onLocalChange(fn: () => void): void { listeners.push(fn) }
