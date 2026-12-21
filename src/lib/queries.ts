// The lists the screens show: searching, filtering, sorting and spotting likely duplicates. Nothing here changes a record.
import type { Recipe } from './types'

export type Sort = 'name' | 'new' | 'rating' | 'cooked'
export type Mode = 'all' | 'dupes' | 'trash'
export interface Filter { q: string; tags: string[]; fav: boolean; mode: Mode; sort: Sort }

/** Lower case, accents dropped: "Pâtes" matches "pates". */
export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
/** Two recipes whose names differ only in punctuation, spacing or capitals count as possible duplicates. */
export const dupKey = (name: string) => norm(name).replace(/[^\p{L}\p{N}]+/gu, '')
export const totalMin = (r: Recipe) => (r.prepMin || 0) + (r.cookMin || 0) + (r.otherMin || 0)
/** A heading inside an ingredient list: "For the sauce:" or "TO SERVE". */
export const isHeading = (line: string) => /:$/.test(line.trim()) || (!/^\d/.test(line) && /[A-Z]{4}/.test(line) && line === line.toUpperCase())
export function minutes(n: number): string {
  if (n < 60) return n + ' min'
  const h = Math.floor(n / 60), m = n % 60
  return m ? `${h} h ${m} min` : `${h} h`
}
export function servingText(r: Recipe): string {
  if (r.servings == null) return ''
  const what = r.yieldNote ? r.yieldNote : r.servings === 1 ? 'serving' : 'servings'
  return `${r.servingsEstimated ? 'about ' : ''}${r.servings} ${what}`
}

const hay = new WeakMap<Recipe, string>()
const text = (r: Recipe) => { let t = hay.get(r); if (t == null) { t = norm([r.name, r.tags.join(' '), r.ingredients.join(' ')].join(' \n ')); hay.set(r, t) } return t }

export function dupGroups(all: Recipe[]): Map<string, Recipe[]> {
  const groups = new Map<string, Recipe[]>()
  for (const r of all) { const k = dupKey(r.name); if (!k) continue; const g = groups.get(k); if (g) g.push(r); else groups.set(k, [r]) }
  for (const [k, g] of groups) if (g.length < 2) groups.delete(k)
  return groups
}

const byName = (a: Recipe, b: Recipe) => norm(a.name).localeCompare(norm(b.name))
export function select(live: Recipe[], deleted: Recipe[], f: Filter): Recipe[] {
  let list = f.mode === 'trash' ? deleted : live
  if (f.mode === 'dupes') { const keys = dupGroups(live); list = list.filter(r => keys.has(dupKey(r.name))) }
  if (f.fav) list = list.filter(r => r.favorite)
  if (f.tags.length) list = list.filter(r => f.tags.every(t => r.tags.includes(t)))
  const words = norm(f.q).split(/\s+/).filter(Boolean)
  if (words.length) list = list.filter(r => { const t = text(r); return words.every(w => t.includes(w)) })
  const out = [...list]
  if (f.mode === 'dupes' || f.sort === 'name') out.sort(byName)
  else if (f.sort === 'new') out.sort((a, b) => b.createdAt - a.createdAt || byName(a, b))
  else if (f.sort === 'rating') out.sort((a, b) => b.rating - a.rating || byName(a, b))
  else out.sort((a, b) => (b.lastCooked || '').localeCompare(a.lastCooked || '') || b.cookCount - a.cookCount || byName(a, b))
  return out
}
