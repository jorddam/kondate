<script lang="ts">
  import { data, removeRecipes, restoreRecipes, setFavorite, status } from '../lib/store.svelte'
  import { select, dupGroups, totalMin, minutes, servingText, type Sort } from '../lib/queries'
  import { ui, go, toggle, stopSelecting, setSort } from '../lib/ui.svelte'
  import type { Recipe } from '../lib/types'
  import Icon from '../components/Icon.svelte'
  import Photo from '../components/Photo.svelte'
  import TagFilterSheet from '../components/TagFilterSheet.svelte'
  import BulkTagSheet from '../components/BulkTagSheet.svelte'

  const d = $derived(data())
  const shown = $derived(select(d.recipes, d.deleted, ui.filter))
  const dupes = $derived([...dupGroups(d.recipes).values()].reduce((n, g) => n + g.length, 0))
  const picked = $derived(new Set(ui.picked))
  const filtered = $derived(!!ui.filter.q || ui.filter.fav || ui.filter.tags.length > 0 || ui.filter.mode !== 'all')
  let tagSheet = $state(false), bulkTag = $state(false), armed = $state(false)
  let searchBox: HTMLInputElement | undefined = $state()

  const meta = (r: Recipe) => [servingText(r), totalMin(r) ? minutes(totalMin(r)) : ''].filter(Boolean).join(', ')
  function clear() { ui.filter.q = ''; ui.filter.fav = false; ui.filter.tags = []; ui.filter.mode = 'all' }
  function setMode(m: 'all' | 'dupes' | 'trash') { ui.filter.mode = ui.filter.mode === m ? 'all' : m; stopSelecting(); armed = false }

  // press and hold a card to start selecting, as in a photo library; a plain tap opens the recipe
  let hold: ReturnType<typeof setTimeout> | undefined, held = false
  function down(r: Recipe) { held = false; clearTimeout(hold); hold = setTimeout(() => { held = true; if (!ui.selecting) { ui.selecting = true; ui.picked = [] } if (!ui.picked.includes(r.id)) toggle(r.id) }, 450) }
  const up = () => clearTimeout(hold)
  function tap(r: Recipe) { if (held) { held = false; return } armed = false; if (ui.selecting) toggle(r.id); else go(r.id) }

  function pickAll() { ui.picked = ui.picked.length === shown.length ? [] : shown.map(r => r.id) }
  function del() { if (!armed) { armed = true; return } removeRecipes(ui.picked); stopSelecting(); armed = false }
  function restore() { restoreRecipes(ui.picked); stopSelecting() }
  function fav() { const ids = ui.picked, all = ids.every(k => d.byId.get(k)?.favorite); setFavorite(ids, !all) }
  $effect(() => { ui.picked.length; armed = false })
  // once the last deleted recipe is restored, or the last duplicate dealt with, go back to the whole library
  $effect(() => { if (status.ready && ((ui.filter.mode === 'trash' && !d.deleted.length) || (ui.filter.mode === 'dupes' && !dupes))) ui.filter.mode = 'all' })   // a changed selection always needs a fresh confirmation

  function keys(e: KeyboardEvent) {
    const t = e.target as HTMLElement
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !ui.editing && !ui.route) { e.preventDefault(); searchBox?.focus() }
    if (e.key === 'Escape' && ui.selecting && !bulkTag) stopSelecting()
  }
</script>

<svelte:window onkeydown={keys} />

<div class="lib">
  <header>
    <h1>Recipes <small>{filtered ? `${shown.length} of ${d.recipes.length}` : d.recipes.length}</small></h1>
    <button class="btn week" onclick={() => go('week')}><Icon name="week" size={18} /><span class="wide">This week</span></button>
    <button class="icon-btn" onclick={() => go('shop')} aria-label="Shopping list" title="Shopping list"><Icon name="basket" /></button>
    <button class="icon-btn" onclick={() => go('ai')} aria-label="Assistant" title="Assistant: photos, suggestions, new recipes"><Icon name="spark" /></button>
    <button class="icon-btn" class:on={ui.selecting} onclick={() => (ui.selecting ? stopSelecting() : (ui.selecting = true))} aria-label="Select recipes" aria-pressed={ui.selecting} title="Select"><Icon name="select" /></button>
    <button class="icon-btn" onclick={() => (ui.editing = { id: null })} aria-label="New recipe" title="New recipe"><Icon name="plus" /></button>
    <button class="icon-btn" onclick={() => go('setup')} aria-label="Settings" title="Settings"><Icon name="settings" /></button>
  </header>

  <div class="tools">
    <label class="search"><Icon name="search" size={18} />
      <input bind:this={searchBox} type="search" placeholder="Search names, ingredients and tags" bind:value={ui.filter.q} autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="search" />
    </label>
    <label class="sort"><span class="dim wide">Sort</span>
      <select value={ui.filter.sort} onchange={e => setSort(e.currentTarget.value as Sort)} disabled={ui.filter.mode === 'dupes'}>
        <option value="name">Name</option><option value="new">Newest</option><option value="rating">Rating</option><option value="cooked">Last cooked</option>
      </select>
    </label>
  </div>

  <div class="chips">
    <button class="chip" class:on={ui.filter.fav} onclick={() => (ui.filter.fav = !ui.filter.fav)} aria-pressed={ui.filter.fav}><Icon name="heart" size={14} filled={ui.filter.fav} />Favorites</button>
    <button class="chip" class:on={ui.filter.tags.length > 0} onclick={() => (tagSheet = true)}><Icon name="tag" size={14} />Tags{ui.filter.tags.length ? ` (${ui.filter.tags.length})` : ''}</button>
    {#each ui.filter.tags as t (t)}
      <button class="chip on" onclick={() => (ui.filter.tags = ui.filter.tags.filter(x => x !== t))} aria-label={`Stop filtering by ${t}`}>{t}<span class="x">×</span></button>
    {/each}
    {#if dupes || ui.filter.mode === 'dupes'}<button class="chip" class:on={ui.filter.mode === 'dupes'} onclick={() => setMode('dupes')} aria-pressed={ui.filter.mode === 'dupes'}>Possible duplicates ({dupes})</button>{/if}
    {#if d.deleted.length || ui.filter.mode === 'trash'}<button class="chip" class:on={ui.filter.mode === 'trash'} onclick={() => setMode('trash')} aria-pressed={ui.filter.mode === 'trash'}>Recently deleted ({d.deleted.length})</button>{/if}
    {#if filtered}<button class="chip plain" onclick={clear}>Show all</button>{/if}
  </div>

  {#if ui.filter.mode === 'dupes'}<p class="hint">Recipes whose names match apart from punctuation, in name order. Open each to compare, then select the copies you do not want.</p>{/if}
  {#if ui.filter.mode === 'trash'}<p class="hint">Deleted recipes stay here and can be restored. Select them to bring them back.</p>{/if}

  {#if !status.ready}
    <p class="empty">Opening your recipes…</p>
  {:else if !d.recipes.length && ui.filter.mode !== 'trash'}
    <div class="empty"><b>No recipes on this device yet</b>Turn on sync in Settings to bring in your library, or add a recipe.
      <p><button class="btn primary" onclick={() => go('setup')}>Open Settings</button> <button class="btn" onclick={() => (ui.editing = { id: null })}>New recipe</button></p></div>
  {:else if !shown.length}
    <div class="empty"><b>Nothing matches</b>{ui.filter.q ? `No recipe has “${ui.filter.q}” in its name, ingredients or tags with these filters.` : 'No recipe fits these filters.'}
      <p><button class="btn" onclick={clear}>Show all recipes</button></p></div>
  {:else}
    <div class="grid" class:selecting={ui.selecting}>
      {#each shown as r (r.id)}
        <button class="card" class:picked={picked.has(r.id)} onclick={() => tap(r)} onpointerdown={() => down(r)} onpointerup={up} onpointerleave={up} onpointercancel={up}
          oncontextmenu={e => { if (held || ui.selecting) e.preventDefault() }} aria-pressed={ui.selecting ? picked.has(r.id) : undefined}>
          <span class="pic"><Photo src={r.image} name={r.name} />
            {#if r.favorite}<span class="fav"><Icon name="heart" size={14} filled /></span>{/if}
            {#if ui.selecting}<span class="tick" class:on={picked.has(r.id)}>{#if picked.has(r.id)}<Icon name="check" size={16} />{/if}</span>{/if}
          </span>
          <span class="name">{r.name || 'Untitled recipe'}</span>
          <span class="meta">{meta(r)}{#if r.rating}<span class="stars" aria-label={`${r.rating} of 5`}>{'★'.repeat(r.rating)}</span>{/if}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

{#if ui.selecting}
  <div class="bar" role="toolbar" aria-label="Selected recipes">
    <span class="count">{ui.picked.length}<span class="wide"> selected</span></span>
    <button class="btn ghost" onclick={pickAll}>{ui.picked.length === shown.length && shown.length ? 'None' : `All ${shown.length}`}</button>
    <span class="grow"></span>
    {#if ui.filter.mode === 'trash'}
      <button class="btn primary" onclick={restore} disabled={!ui.picked.length}><Icon name="undo" size={18} />Restore</button>
    {:else}
      <button class="btn" onclick={() => (bulkTag = true)} disabled={!ui.picked.length}><Icon name="tag" size={18} /><span class="wide">Tags</span></button>
      <button class="btn" onclick={fav} disabled={!ui.picked.length} aria-label="Favorite"><Icon name="heart" size={18} /><span class="wide">Favorite</span></button>
      <button class="btn danger" class:armed onclick={del} disabled={!ui.picked.length}><Icon name="trash" size={18} />{#if armed}Delete {ui.picked.length}?{:else}<span class="wide">Delete</span>{/if}</button>
    {/if}
    <button class="btn ghost" onclick={stopSelecting}>Done</button>
  </div>
{/if}

{#if tagSheet}<TagFilterSheet onclose={() => (tagSheet = false)} />{/if}
{#if bulkTag}<BulkTagSheet ids={ui.picked} onclose={() => (bulkTag = false)} />{/if}

<style>
  .lib { max-width: 78rem; margin: 0 auto; padding: 0 1rem 8rem; }
  header { position: sticky; top: 0; z-index: 6; background: var(--bg); display: flex; align-items: center; gap: .25rem; padding: calc(env(safe-area-inset-top) + .75rem) 0 .35rem; }
  h1 { font-size: 1.6rem; font-weight: 700; flex: 1; letter-spacing: -.01em; }
  h1 small { color: var(--dim); font-size: .9rem; font-weight: 400; margin-left: .4rem; letter-spacing: 0; }
  .icon-btn.on { background: var(--accent); color: var(--on-accent); }
  .week { margin-right: .3rem; padding: 0 .8rem; }
  .tools { display: flex; gap: .6rem; align-items: center; position: sticky; top: calc(env(safe-area-inset-top) + 3.6rem); z-index: 5; background: var(--bg); padding: .25rem 0 .5rem; }
  .search { flex: 1; display: flex; align-items: center; gap: .5rem; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 0 .75rem; color: var(--dim); min-width: 0; }
  .search:focus-within { border-color: var(--accent); }
  .search input { border: 0; background: none; padding: .65rem 0; color: var(--text); min-width: 0; }
  .sort { display: flex; align-items: center; gap: .4rem; font-size: .9rem; flex: none; }
  .sort select { width: auto; padding: .55rem .6rem; }
  .chips { display: flex; gap: .4rem; flex-wrap: wrap; padding: .15rem 0 .75rem; }
  .chip { min-height: 2rem; cursor: pointer; }
  .chip .x { color: inherit; opacity: .7; margin-left: .1rem; }
  .chip.plain { background: none; border-color: transparent; color: var(--accent); }
  .hint { color: var(--dim); font-size: .9rem; padding: 0 0 .8rem; max-width: 44rem; }
  .empty p { margin-top: 1rem; display: flex; gap: .5rem; justify-content: center; flex-wrap: wrap; }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.500rem, 1fr)); gap: 1.1rem .9rem; }
  @media (min-width: 700px) { .grid { grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 1.4rem 1.1rem; } }
  .card { display: flex; flex-direction: column; text-align: left; gap: .15rem; min-width: 0; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; border-radius: 12px; }
  .pic { position: relative; display: block; aspect-ratio: 4 / 3; border-radius: 12px; overflow: hidden; background: var(--panel); container-type: inline-size; margin-bottom: .35rem; }
  .card.picked .pic { outline: 3px solid var(--accent); outline-offset: -3px; }
  .fav { position: absolute; left: .4rem; bottom: .4rem; display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 50%; background: rgba(0, 0, 0, .55); color: var(--warn); }
  .tick { position: absolute; right: .4rem; top: .4rem; width: 1.6rem; height: 1.6rem; border-radius: 50%; border: 2px solid #fff; background: rgba(0, 0, 0, .35); display: grid; place-items: center; }
  .tick.on { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .name { font-weight: 600; font-size: .95rem; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .meta { color: var(--dim); font-size: .8rem; display: flex; gap: .4rem; flex-wrap: wrap; min-height: 1.1rem; }
  .stars { color: var(--accent); letter-spacing: -.05em; }

  .bar { position: fixed; z-index: 30; left: 50%; transform: translateX(-50%); bottom: calc(env(safe-area-inset-bottom) + .75rem); width: min(46rem, calc(100vw - 1rem));
    background: var(--raise); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 8px 30px rgba(0, 0, 0, .45); display: flex; align-items: center; gap: .35rem; padding: .45rem .5rem .45rem .9rem; }
  .bar .count { font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .bar .btn { padding: 0 .7rem; }
  .bar .btn.armed { background: var(--warn); border-color: var(--warn); color: #1a0d09; font-weight: 600; }
  @media (max-width: 560px) { .wide { display: none; } .bar { padding-left: .8rem; gap: .2rem; } .bar .btn { padding: 0 .6rem; } .sort select { padding: .55rem .35rem; max-width: 7.500rem; } }
</style>
