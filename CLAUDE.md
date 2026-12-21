# Kondate: notes for Claude

A single-user recipe manager for Jordan, built to replace the CookBook app. Static site on GitHub Pages (this repo), data in the private repo `jorddam/kondate-data`. Keep this file current when a decision changes.

## Decisions that are settled

- Same shape as Dandori: TypeScript, Svelte 5, Vite, base path `/kondate/`, local-first (IndexedDB), dark, the palette shared with Gyokan, Kikitori and Dandori.
- Sync is Dandori's: every edit is a change record, each device writes only new files in `ops/<device>/`, fields merge by newest stamp, deletes are records too. `snapshot.json` in the data repo holds the imported library and is read whole whenever it changes.
- Recipes never go in this public repository: many are copied from cookbooks. A preview build may carry `seed.json` beside the page; the published site has none and gets its recipes by sync.
- Everything on jorddam.github.io shares storage, so names are prefixed: database `kondate`, localStorage `kondate.*`, caches `kondate-*`.
- Bulk actions are the reason this app exists (CookBook could only delete by tag): select many, then tag, favorite, delete. Deleted recipes stay restorable under "Recently deleted".
- When fixing imported recipes, add nothing to them. The one exception is a serving estimate, which leans low (2 when it could be 2 or 4) and is marked `servingsEstimated` until Jordan types a number himself.

## Where things are

- `src/lib/`: `types.ts` (the Recipe record), `merge.ts` + `hlc.ts` (change records), `db.ts`, `store.svelte.ts` (all data and every action; edits go through `commit`), `queries.ts` (search, filters, sort, possible duplicates, wording), `sync.ts` + `syncer.svelte.ts`, `ui.svelte.ts` (page, filter, selection).
- `src/views/`: `Library.svelte` (grid, search, chips, selection bar), `RecipeView.svelte`, `SettingsView.svelte`. `src/components/`: `EditSheet`, `TagFilterSheet`, `BulkTagSheet`, `Photo`, `Sheet`, `Toast`, `Icon`.
- Pages are plain hash names: empty is the library, `r-…` is a recipe (its id), `setup` is Settings.

## State of the build

- Stage 1 (library) is built: 316 recipes imported from CookBook's YAML export, search, tag and favorite filters, sort, recipe page, editor, bulk select, possible duplicates, recently deleted, backup, sync.
- Pictures still point at CookBook's servers (`image` holds the address). They need copying into the data repo before Jordan stops using CookBook.
- Sync has only been run against a stand-in in Dandori's tests, never from this app against the real API.
- Not built: stage 2 (cook mode, serving scaling, unit conversion), stage 3 (meal planner, shopping list, pantry), stage 4 (adding recipes from a link, pasted text or a photo; Claude's weekly plan and store carts).
