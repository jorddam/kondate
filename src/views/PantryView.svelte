<script lang="ts">
  import { addPantry, data, removePantry } from '../lib/store.svelte'
  import { staples } from '../lib/shopping'
  import { ui, back, go, notify } from '../lib/ui.svelte'
  import Icon from '../components/Icon.svelte'
  import StockPick from '../components/StockPick.svelte'

  const d = $derived(data())
  const often = $derived(staples(d.recipes, d.pantry, 30))
  const out = $derived(d.pantry.filter(p => p.out).length)
  const low = $derived(d.pantry.filter(p => p.low && !p.out).length)
  let typed = $state('')
  function add(e: Event) {
    e.preventDefault()
    // several at once: "cumin, soy sauce, rice"
    const names = typed.split(/[,\n]/).map(s => s.trim()).filter(Boolean); if (!names.length) return
    const added = names.filter(n => addPantry(n)).length
    if (!added) notify(names.length === 1 ? 'That is already in your pantry' : 'Those are already in your pantry')
    typed = ''
  }
</script>

<div class="page-layer"><div class="wrap">
  <header>
    <button class="icon-btn" onclick={back} aria-label="Back"><Icon name="left" /></button>
    <h1>Pantry <small>{d.pantry.length}{#if low}, {low} low{/if}{#if out}, {out} run out{/if}</small></h1>
  </header>
  <p class="lead">What you keep in the kitchen. Recipe lines that name these stay off the shopping list. Mark something Low and the list asks whether to buy more; mark it Out and it goes on the list.</p>

  <form class="add" onsubmit={add}>
    <input bind:value={typed} placeholder="Add: cumin, soy sauce, rice" aria-label="Add to the pantry" autocapitalize="off" autocomplete="off" enterkeyhint="done" />
    <button class="btn primary" type="submit" disabled={!typed.trim()}>Add</button>
  </form>
  <button class="add-line" onclick={() => { ui.assist = 'pantry'; go('ai') }}><Icon name="camera" size={20} />Update from photos with the assistant</button>

  {#if d.pantry.length}
    <ul class="rows">
      {#each d.pantry as p (p.id)}
        <li>
          <span class="name" class:gone={p.out}>{p.name}</span>
          <StockPick item={p} />
          <button class="icon-btn" onclick={() => removePantry(p.id)} aria-label={`Remove ${p.name} from the pantry`}><Icon name="trash" size={18} /></button>
        </li>
      {/each}
    </ul>
  {:else}
    <div class="empty"><b>Your pantry is empty</b>Add what you always have on hand, by typing above or tapping below.</div>
  {/if}

  {#if often.length}
    <section class="often">
      <h2>Often in your recipes</h2>
      <p class="dim">Tap what you keep in the kitchen. The number is how many recipes call for it.</p>
      <div class="chips">
        {#each often as s (s.name)}<button class="chip" onclick={() => addPantry(s.name)}><Icon name="plus" size={14} />{s.name} <span class="dim">{s.uses}</span></button>{/each}
      </div>
    </section>
  {/if}
</div></div>

<style>
  .page-layer { position: fixed; inset: 0; z-index: 21; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .wrap { max-width: 46rem; margin: 0 auto; padding: 0 1rem 6rem; }
  header { position: sticky; top: 0; z-index: 3; background: var(--bg); display: flex; align-items: center; gap: .3rem; padding: calc(env(safe-area-inset-top) + .6rem) 0 .5rem; margin-left: -.4rem; }
  h1 { font-size: 1.45rem; font-weight: 700; flex: 1; }
  h1 small { color: var(--dim); font-size: .85rem; font-weight: 400; margin-left: .4rem; }
  .lead { color: var(--dim); line-height: 1.5; margin: .4rem 0 1rem; max-width: 38rem; }
  .add { display: flex; gap: .5rem; margin-bottom: .6rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  .rows li { display: flex; align-items: center; gap: .5rem; min-height: 3rem; border-bottom: 1px solid var(--line); }
  .name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .name::first-letter { text-transform: uppercase; }
  .name.gone { color: var(--dim); }
  .often { margin-top: 2.2rem; }
  .often h2 { font-size: 1rem; font-weight: 700; }
  .often p { font-size: .88rem; margin: .15rem 0 .8rem; }
  .chips { display: flex; flex-wrap: wrap; gap: .45rem; }
  .chips .chip { min-height: 2.2rem; padding: 0 .75rem; cursor: pointer; }
  .chips .chip:hover { border-color: var(--accent); }
</style>
