<script lang="ts">
  import { data, renameTag } from '../lib/store.svelte'
  import { ui, notify } from '../lib/ui.svelte'
  import Sheet from './Sheet.svelte'
  import Icon from './Icon.svelte'
  // Choose tags to filter the library by, or rename, merge and remove tags across every recipe.
  let { onclose }: { onclose: () => void } = $props()
  const d = $derived(data())
  let managing = $state(false), editing = $state(''), name = $state(''), armed = $state('')
  const flip = (t: string) => { ui.filter.tags = ui.filter.tags.includes(t) ? ui.filter.tags.filter(x => x !== t) : [...ui.filter.tags, t] }
  function start(t: string) { editing = t; name = t; armed = '' }
  function save() {
    const to = name.trim()
    if (to && to !== editing) { renameTag(editing, to); ui.filter.tags = ui.filter.tags.map(x => x === editing ? to : x).filter((x, i, a) => a.indexOf(x) === i); notify(d.tags.some(t => t.name === to) ? `Merged into ${to}` : `Renamed to ${to}`) }
    editing = ''
  }
  function remove(t: string) { if (armed !== t) { armed = t; return } renameTag(t, ''); ui.filter.tags = ui.filter.tags.filter(x => x !== t); armed = ''; editing = '' }
</script>

<Sheet title={managing ? 'Edit tags' : 'Filter by tag'} {onclose}>
  {#if !d.tags.length}
    <p class="dim">No recipe has a tag yet. Add tags when editing a recipe, or select several recipes and choose Tags.</p>
  {:else if !managing}
    <p class="dim note">Shows recipes that have every tag you pick.</p>
    <div class="cloud">
      {#each d.tags as t (t.name)}
        <button class="chip" class:on={ui.filter.tags.includes(t.name)} onclick={() => flip(t.name)} aria-pressed={ui.filter.tags.includes(t.name)}>{t.name}<span class="n">{t.count}</span></button>
      {/each}
    </div>
  {:else}
    <p class="dim note">Renaming a tag to the name of another one merges them. Removing a tag leaves its recipes in place.</p>
    {#each d.tags as t (t.name)}
      <div class="row">
        {#if editing === t.name}
          <input type="text" bind:value={name} aria-label="Tag name" onkeydown={e => { if (e.key === 'Enter') save() }} />
          <button class="btn primary" onclick={save}>Save</button>
          <button class="btn danger" onclick={() => remove(t.name)}>{armed === t.name ? `Remove from ${t.count}?` : 'Remove'}</button>
        {:else}
          <span class="grow">{t.name} <span class="dim">{t.count}</span></span>
          <button class="icon-btn" onclick={() => start(t.name)} aria-label={`Edit ${t.name}`}><Icon name="edit" size={18} /></button>
        {/if}
      </div>
    {/each}
  {/if}
  <div class="foot">
    {#if d.tags.length}<button class="btn ghost" onclick={() => { managing = !managing; editing = '' }}>{managing ? 'Back to filter' : 'Edit tags'}</button>{/if}
    <span class="grow"></span>
    {#if !managing && ui.filter.tags.length}<button class="btn" onclick={() => (ui.filter.tags = [])}>Clear</button>{/if}
    <button class="btn primary" onclick={onclose}>Done</button>
  </div>
</Sheet>

<style>
  .note { font-size: .9rem; margin-bottom: .8rem; }
  .cloud { display: flex; flex-wrap: wrap; gap: .45rem; }
  .chip { min-height: 2.2rem; font-size: .95rem; padding: .25rem .75rem; }
  .n { color: var(--dim); font-size: .8rem; margin-left: .15rem; }
  .row { display: flex; align-items: center; gap: .5rem; min-height: 3rem; border-bottom: 1px solid var(--line); }
  .row input { flex: 1; min-width: 0; }
  .foot { display: flex; gap: .5rem; align-items: center; margin-top: 1.1rem; }
</style>
