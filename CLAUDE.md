# Kondate: notes for Claude

A single-user recipe manager for Jordan, built to replace the CookBook app. Static site on GitHub Pages (this repo), data in the private repo `jorddam/kondate-data`. Keep this file current when a decision changes.

## Decisions that are settled

- Same shape as Dandori: TypeScript, Svelte 5, Vite, base path `/kondate/`, local-first (IndexedDB), dark, the palette shared with Gyokan, Kikitori and Dandori.
- Sync is Dandori's: every edit is a change record, each device writes only new files in `ops/<device>/`, fields merge by newest stamp, deletes are records too. `snapshot.json` in the data repo holds the imported library and is read whole whenever it changes.
- Recipes never go in this public repository: many are copied from cookbooks. A preview build may carry `seed.json` beside the page; the published site has none and gets its recipes by sync.
- Everything on jorddam.github.io shares storage, so names are prefixed: database `kondate`, localStorage `kondate.*`, caches `kondate-*`.
- Bulk actions are the reason this app exists (CookBook could only delete by tag): select many, then tag, favorite, delete. Deleted recipes stay restorable under "Recently deleted".
- When fixing imported recipes, add nothing to them. The one exception is a serving estimate, which leans low (2 when it could be 2 or 4) and is marked `servingsEstimated` until Jordan types a number himself.

## The week's dinners

- Jordan plans when he presses a button, not on a set day: `#week` (`WeekView.svelte`) offers three themed sets of three dinners (`suggest` in `planner.ts`). The three themes come from different families, so the sets feel unlike each other; each set is picked to cover protein, grains and vegetables, and says when it has no fruit. Covering the groups decides which trio wins; ratings and favorites are only a drawing weight (a five-star favorite is drawn about twice as often), because as a score bonus they kept every unrated new recipe out of the sets. Library recipes only; dinners from the last three plans or cooked in the last 21 days are left out.
- The app cannot reach Claude from a button, so it works from the planning index: one record (`type: 'index'`, id `planning-index`) that Claude writes into the data repo. It lists the themes (id, name, family, blurb) and, for each dinner recipe, its themes and food groups. It is planning data beside the recipes, never fields on them. Claude refreshes it when recipes are added (`scripts` in the chat workspace built the first one by hand: 201 dinners, 14 themes; recipes with meat were left out. It now lists 418 dinners: 63 from Plenty, 119 from Tenderheart and 35 from Love Real Food were added with those books).
- Sets on offer live only on the device (`kondate.offer`). Choosing one saves a `plan` record (theme, meals, cooked, the sets that were offered, done), which syncs; Claude reads it to build the shopping list and carts. "Cooked" ticks also count on the recipe. Swap replaces one dinner with another of the same theme or one that was offered alongside.
- `tools/claude.mjs plans <path to a kondate-data clone>` prints the plans and the current plan's ingredient lines.

## Where things are

- `src/lib/`: `types.ts` (the Recipe record), `merge.ts` + `hlc.ts` (change records), `db.ts`, `store.svelte.ts` (all data and every action; edits go through `commit`), `queries.ts` (search, filters, sort, possible duplicates, wording), `sync.ts` + `syncer.svelte.ts`, `planner.ts` (the week's sets), `ui.svelte.ts` (page, filter, selection).
- `src/views/`: `Library.svelte` (grid, search, chips, selection bar), `RecipeView.svelte`, `WeekView.svelte`, `SettingsView.svelte`. `src/components/`: `EditSheet`, `TagFilterSheet`, `BulkTagSheet`, `Photo`, `Sheet`, `Toast`, `Icon`.
- Pages are plain hash names: empty is the library, `r-…` is a recipe (its id), `week` is This week, `setup` is Settings.

## State of the build

- Stage 1 (library) is built: 639 recipes (316 imported from CookBook's YAML export, 95 from Ottolenghi's Plenty, 158 from Hetty Lui McKinnon's Tenderheart, 70 from Kathryne Taylor's Love Real Food), search, tag and favorite filters, sort, recipe page, editor, bulk select, possible duplicates, recently deleted, backup, sync.
- Recipes Claude adds from a cookbook (Plenty was the first; `scripts/plenty_*.py` in the chat workspace): ingredients as printed, the method rewritten in Claude's words, no headnotes or photos, ids `r-<book>-<slug>`, tags for the author and the book plus `Dinner` or `Side Dishes`, the chapter in `source`. Sub-lists ("Sauce:") go after the main list. Tenderheart (`scripts/th_*.py`) added two more kinds: `Condiments and Sauces` for building blocks other recipes call for (Umami Crisp, Vegan Dashi) and `Project` for dumplings, buns and handmade noodles. Its "Substitute" and "Vegetable swap" lists and yields ("Makes 12") are kept in `notes`, its Vegan and Gluten-free labels as tags, and "see this page" is replaced by the recipe's name. Jordan wanted no sweets from it. Love Real Food (`scripts/lrf_*.py`) was added for easier meals: mains, soups, salads, snacks, sauces and the savory breakfasts (tagged `Breakfast`), without its sweets, drinks, granola and breakfast baking. Six Seasons was reviewed and Jordan chose to skip the whole book: about half of it is meat, fish, or vegetables with anchovy or pancetta. Only the ones tagged `Dinner` go in the planning index; rice or noodles listed "to serve" count as the grain. They are written into `snapshot.json` with a `claude` stamp. Jordan skips recipes built on ingredients he cannot easily buy.
- A preview build (base `./`) reads `seed.json` on every start, so later additions reach a preview that was already open; edits made in the preview keep their newer stamps.
- Pictures still point at CookBook's servers (`image` holds the address). They need copying into the data repo before Jordan stops using CookBook.
- Sync has only been run against a stand-in in Dandori's tests, never from this app against the real API.
- Built ahead of stage 3: the This week page and the set generator (above). Not built from stage 3: shopping list, pantry, a calendar.
- Not built: stage 2 (cook mode, serving scaling, unit conversion), the rest of stage 3, stage 4 (adding recipes from a link, pasted text or a photo; Claude's weekly plan and store carts).
