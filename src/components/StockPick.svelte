<script lang="ts">
  // One pantry item's state, as three buttons: in stock, running low, run out.
  import { setStock } from '../lib/store.svelte'
  import { stockOf, type PantryItem, type Stock } from '../lib/types'
  let { item }: { item: PantryItem } = $props()
  const OPTIONS: { id: Stock; name: string }[] = [{ id: 'in', name: 'In stock' }, { id: 'low', name: 'Low' }, { id: 'out', name: 'Out' }]
  const now = $derived(stockOf(item))
</script>

<div class="pick" role="radiogroup" aria-label={`How much ${item.name} is left`}>
  {#each OPTIONS as o (o.id)}
    <button role="radio" aria-checked={now === o.id} class={now === o.id ? 'on ' + o.id : ''} onclick={() => { if (now !== o.id) setStock(item.id, o.id) }}>{o.name}</button>
  {/each}
</div>

<style>
  .pick { display: inline-flex; flex: none; border: 1px solid var(--line); border-radius: 999px; padding: 2px; background: var(--panel); }
  button { min-height: 2rem; padding: 0 .7rem; border-radius: 999px; font-size: .85rem; color: var(--dim); white-space: nowrap; }
  button.on { background: var(--raise); color: var(--text); font-weight: 600; }
  button.on.low { background: var(--accent); color: var(--on-accent); }
  button.on.out { background: var(--warn); color: #1a0f0d; }
  @media (max-width: 420px) { button { padding: 0 .5rem; font-size: .8rem; } }
</style>
