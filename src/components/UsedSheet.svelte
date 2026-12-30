<script lang="ts">
  // After "Cooked today": the pantry items this recipe called for, to mark any that are now low or gone.
  // No amounts are tracked; this is the moment the cook knows what the jar looks like.
  import { untrack } from 'svelte'
  import { data } from '../lib/store.svelte'
  import { usedFrom } from '../lib/shopping'
  import { ui } from '../lib/ui.svelte'
  import type { Id } from '../lib/types'
  import Sheet from './Sheet.svelte'
  import StockPick from './StockPick.svelte'

  let { id }: { id: Id } = $props()
  // the rows are fixed when the sheet opens, so one marked "Out" stays in view and can be changed back
  const ids = untrack(() => { const d = data(), r = d.byId.get(id); return r ? usedFrom(r, d.pantry).map(p => p.id) : [] })
  const rows = $derived(data().pantry.filter(p => ids.includes(p.id)))
  const close = () => { ui.used = '' }
</script>

<Sheet title="Anything running low?" onclose={close}>
  <p class="dim">From your pantry, this recipe used:</p>
  <ul>
    {#each rows as p (p.id)}<li><span>{p.name}</span><StockPick item={p} /></li>{/each}
  </ul>
  <div class="foot"><button class="btn primary" onclick={close}>Done</button></div>
</Sheet>

<style>
  .dim { color: var(--dim); margin-bottom: .3rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: .6rem; min-height: 3rem; border-bottom: 1px solid var(--line); }
  li span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  li span::first-letter { text-transform: uppercase; }
  .foot { display: flex; justify-content: flex-end; margin-top: 1rem; }
</style>
