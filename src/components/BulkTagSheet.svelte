<script lang="ts">
  import { data, tagRecipes } from '../lib/store.svelte'
  import type { Id } from '../lib/types'
  import Sheet from './Sheet.svelte'
  // Add a tag to, or take a tag off, every selected recipe at once.
  let { ids, onclose }: { ids: Id[]; onclose: () => void } = $props()
  const d = $derived(data())
  let fresh = $state('')
  const have = (t: string) => ids.filter(k => d.byId.get(k)?.tags.includes(t)).length
  function addNew() { const t = fresh.trim(); if (!t) return; tagRecipes(ids, t, true); fresh = '' }
</script>

<Sheet title={`Tags for ${ids.length} recipe${ids.length === 1 ? '' : 's'}`} {onclose}>
  <form class="new" onsubmit={e => { e.preventDefault(); addNew() }}>
    <input type="text" bind:value={fresh} placeholder="New tag" aria-label="New tag" autocapitalize="off" />
    <button class="btn primary" disabled={!fresh.trim()}>Add to all</button>
  </form>
  {#each d.tags as t (t.name)}
    {@const n = have(t.name)}
    <div class="row">
      <span class="grow">{t.name} <span class="dim">{n ? `on ${n} of ${ids.length}` : ''}</span></span>
      {#if n < ids.length}<button class="btn" onclick={() => tagRecipes(ids, t.name, true)}>Add</button>{/if}
      {#if n > 0}<button class="btn ghost" onclick={() => tagRecipes(ids, t.name, false)}>Take off</button>{/if}
    </div>
  {/each}
  <div class="foot"><button class="btn primary" onclick={onclose}>Done</button></div>
</Sheet>

<style>
  .new { display: flex; gap: .5rem; margin-bottom: .6rem; }
  .new input { flex: 1; min-width: 0; }
  .row { display: flex; align-items: center; gap: .4rem; min-height: 3rem; border-bottom: 1px solid var(--line); }
  .foot { display: flex; justify-content: flex-end; margin-top: 1rem; }
</style>
