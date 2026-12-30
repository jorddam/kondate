// Applying change records. Each field keeps the stamp of the change that set it, and a change only lands on a field
// when its stamp is newer. Applied in any order, any number of times, the same set of changes gives the same records.
import type { Entity, EntityType, Id, Op } from './types'

export function blank(type: EntityType, id: Id): Entity {
  if (type === 'index') return { id, type, deleted: false, _t: {}, themes: [], recipes: {}, updatedAt: 0 }
  if (type === 'plan') return { id, type, deleted: false, _t: {}, createdAt: 0, theme: '', name: '', meals: [], cooked: [], offered: [], done: false, subs: {} }
  if (type === 'pantry') return { id, type, deleted: false, _t: {}, name: '', out: false, low: false, createdAt: 0 }
  if (type === 'stores') return { id, type, deleted: false, _t: {}, where: {}, updatedAt: 0 }
  if (type === 'list') return { id, type, deleted: false, _t: {}, plan: null, have: [], need: [], extra: [], got: [], was: {}, updatedAt: 0 }
  return { id, type: 'recipe', deleted: false, _t: {}, name: '', description: '', servings: null, yieldNote: '', servingsEstimated: false,
    prepMin: null, cookMin: null, otherMin: null, tags: [], ingredients: [], steps: [], notes: '', source: '', rating: 0, favorite: false,
    cookCount: 0, lastCooked: null, image: '', images: [], video: '', nutrition: '', createdAt: 0, uses: [] }
}

/** Returns the record after the change (a new object), or the same object when nothing in the change was newer. */
export function applyOp(current: Entity | undefined, op: Op): Entity {
  const base = current ?? blank(op.e, op.k)
  let next: Record<string, unknown> | null = null
  for (const field of Object.keys(op.f)) {
    if (field === 'id' || field === 'type' || field === '_t') continue
    const seen = base._t[field]
    if (seen && seen >= op.id) continue
    next ??= { ...base, _t: { ...base._t } }
    next[field] = op.f[field];
    (next._t as Record<string, string>)[field] = op.id
  }
  return next ? (next as unknown as Entity) : current ?? base
}

export function applyOps(map: Map<Id, Entity>, ops: Op[]): Set<Id> {
  const touched = new Set<Id>()
  for (const op of ops) {
    const before = map.get(op.k), after = applyOp(before, op)
    if (after !== before) { map.set(op.k, after); touched.add(op.k) }
  }
  return touched
}

/** Folds another copy of a record into ours, field by field, newest stamp winning: how a snapshot or a backup is taken in. */
export function mergeEntity(local: Entity | undefined, remote: Entity): Entity {
  if (!local) return remote
  let next: Record<string, unknown> | null = null
  for (const field of Object.keys(remote._t || {})) {
    const theirs = remote._t[field], ours = local._t[field]
    if (ours && ours >= theirs) continue
    next ??= { ...local, _t: { ...local._t } }
    next[field] = (remote as unknown as Record<string, unknown>)[field];
    (next._t as Record<string, string>)[field] = theirs
  }
  return next ? (next as unknown as Entity) : local
}
