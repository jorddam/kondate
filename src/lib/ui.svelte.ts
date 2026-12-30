// What is on screen: the page, the library's filter, the selection, and short notices. Kept per device, never synced.
import type { Id, Recipe } from './types'
import type { Filter } from './queries'

// Pages are plain hash names: '' is the library, 'r-…' a recipe (its id), 'c-r-…' the cooking view of that recipe, 'week' the week's dinners, 'ai' the assistant, 'shop' the shopping list, 'cart' the Kroger cart, 'pantry' the pantry, 'setup' the settings page.
const read = () => decodeURIComponent(location.hash.replace(/^#/, ''))
export const ui = $state({
  route: read(),
  from: '',                                    // the page a recipe was opened from: 'week' keeps This week underneath it
  filter: { q: '', tags: [], fav: false, mode: 'all', sort: 'name' } as Filter,
  selecting: false,
  picked: [] as Id[],
  editing: null as null | { id: Id | null; draft?: Partial<Recipe> },   // the editor sheet: an id, or null inside it for a new recipe; draft: what the assistant read, to check before saving
  used: '' as Id,                              // the recipe just cooked, while the "what did it use up" sheet is open
  assist: 'pantry' as 'pantry' | 'cook' | 'recipe',   // which of the assistant's jobs is open
  notice: '',
})
addEventListener('hashchange', () => {
  const next = read()
  ui.from = /^(c-)?r-/.test(next) ? (ui.route === 'week' ? 'week' : ui.from) : ''
  ui.route = next
})
/** The recipe a route shows: its own page, or the cooking view on top of it. */
export const recipeOf = (route: string): string => (route.startsWith('c-') ? route.slice(2) : route.startsWith('r-') ? route : '')
export function go(route: string): void { if (read() === route) return; location.hash = route }
export function back(): void { if (history.length > 1 && ui.route) history.back(); else go('') }

let noticeTimer: ReturnType<typeof setTimeout> | undefined
export function notify(text: string): void { ui.notice = text; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { ui.notice = '' }, 3500) }

export function toggle(id: Id): void { ui.picked = ui.picked.includes(id) ? ui.picked.filter(x => x !== id) : [...ui.picked, id] }
export function stopSelecting(): void { ui.selecting = false; ui.picked = [] }

const SORT = 'kondate.sort'
try { const s = localStorage.getItem(SORT); if (s === 'name' || s === 'new' || s === 'rating' || s === 'cooked') ui.filter.sort = s } catch { /* default order */ }
export function setSort(s: Filter['sort']): void { ui.filter.sort = s; try { localStorage.setItem(SORT, s) } catch { /* not remembered */ } }
