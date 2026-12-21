# 献立 Kondate

Jordan's personal recipe manager. A static site on GitHub Pages; the recipes live in the private repository `jorddam/kondate-data` and sync between devices through GitHub's API.

- `npm run dev` runs it locally, `npm test` and `npm run check` must pass, `npm run build` makes the site.
- `KONDATE_BASE=./ npx vite build` makes a copy that runs from any folder (used for previews).
- Recipes are never stored in this repository.
