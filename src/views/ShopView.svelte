<script lang="ts">
  import { addPantry, data, editList, listId, setOut, setStore, tickGot } from '../lib/store.svelte'
  import { asText, buildList, storeOf, type ShopItem } from '../lib/shopping'
  import { STORES, type Store } from '../lib/types'
  import { planSubs } from '../lib/subs'
  import { back, go, notify } from '../lib/ui.svelte'
  import type { Recipe } from '../lib/types'
  import Icon from '../components/Icon.svelte'

  const d = $derived(data())
  const plan = $derived(d.plans.find(p => !p.done) ?? null)
  // dinners already cooked need no shopping
  const meals = $derived(plan ? plan.meals.filter(id => !plan.cooked.includes(id)).map(id => d.byId.get(id)).filter((r): r is Recipe => !!r && !r.deleted) : [])
  const list = $derived(d.lists.get(listId(plan?.id ?? null)))
  // recipes the dinners call for (a dashi, a curry roux) are shopped for too, in place of the line that asks for them
  const ex = $derived(planSubs(meals, d.byId, plan, d.plans, d.pantry))
  const making = $derived(ex.subs.filter(s => s.on))
  const items = $derived(buildList(ex.cook, d.pantry, list, ex.skip))
  const need = $derived(items.filter(i => i.state === 'need'))
  const have = $derived(items.filter(i => i.state === 'have' && !i.low))
  // in the pantry but marked Low: not on the list until he says so
  const low = $derived(items.filter(i => i.state === 'have' && i.low))
  // each thing is bought at Walmart unless told otherwise; the choice is remembered for later weeks
  const groups = $derived(STORES.map(s => ({ s, rows: need.filter(i => storeOf(i.key, d.stores) === s.id) })).filter(g => g.rows.length))
  const left = $derived(need.filter(i => !i.got && storeOf(i.key, d.stores) !== 'skip').length)

  const pid = () => plan?.id ?? null
  const without = (a: string[] | undefined, k: string) => (a ?? []).filter(x => x !== k)
  const withKey = (a: string[] | undefined, k: string) => [...without(a, k), k]
  // ticking something the pantry had as low or run out puts it back in stock; unticking undoes that
  function tick(i: ShopItem) { tickGot(pid(), [i], !i.got) }
  function haveIt(i: ShopItem) { editList(pid(), { have: withKey(list?.have, i.key), need: without(list?.need, i.key) }, `${i.name}: not on the list this time`) }
  function needIt(i: ShopItem) { editList(pid(), { have: without(list?.have, i.key), need: i.pantry ? withKey(list?.need, i.key) : without(list?.need, i.key) }) }
  function drop(i: ShopItem) {
    if (i.why === 'extra') editList(pid(), { extra: without(list?.extra, i.name), got: without(list?.got, i.key) }, 'Removed from the list')
    else if (i.why === 'out' && i.pantry) setOut(i.pantry, false)
    else editList(pid(), { need: without(list?.need, i.key), got: without(list?.got, i.key) })
  }
  function keep(i: ShopItem) { if (addPantry(i.name)) notify(`${i.name} is in your pantry now`) }
  let typed = $state('')
  function add(e: Event) {
    e.preventDefault()
    const t = typed.trim().replace(/\s+/g, ' '); if (!t) return
    if (!(list?.extra ?? []).includes(t)) editList(pid(), { extra: [...(list?.extra ?? []), t] })
    typed = ''
  }
  async function copy() {
    try { await navigator.clipboard.writeText(asText(items, d.stores)); notify('List copied') } catch { notify('This browser would not copy the list') }
  }
  const sub = (i: ShopItem) => i.why === 'out' && !i.lines.length ? 'Ran out' : i.why === 'extra' ? 'Added by you' : i.low && !i.lines.length ? 'Running low' : ''
  let showHave = $state(false)
</script>

<div class="page-layer"><div class="wrap">
  <header>
    <button class="icon-btn" onclick={back} aria-label="Back"><Icon name="left" /></button>
    <h1>Shopping list {#if need.length}<small>{left} to get</small>{/if}</h1>
    <button class="btn" onclick={() => go('pantry')}><Icon name="jar" size={18} /><span class="wide">Pantry</span></button>
  </header>

  {#if plan}
    <p class="lead">For <b>{plan.name}</b>: {meals.length ? meals.map(r => r.name).join(', ') : 'every dinner is cooked'}.{#if making.length}{' '}Also making {making.map(s => s.recipe.name).join(', ')}.{/if}</p>
  {:else}
    <p class="lead">No week is planned, so this list holds only what you add and what the pantry ran out of. <button class="link" onclick={() => go('week')}>Plan this week's dinners</button></p>
  {/if}

  <form class="add" onsubmit={add}>
    <input bind:value={typed} placeholder="Add something else" aria-label="Add something else to the list" autocapitalize="off" autocomplete="off" enterkeyhint="done" />
    <button class="btn" type="submit" disabled={!typed.trim()}>Add</button>
  </form>

  {#if need.length}
    {#each groups as g (g.s.id)}
    <h2 class="store">{g.s.name} <small>{g.rows.length}</small></h2>
    <ul class="rows">
      {#each g.rows as i (i.key)}
        <li class:got={i.got}>
          <button class="tick" class:on={i.got} onclick={() => tick(i)} aria-pressed={i.got} aria-label={i.got ? `${i.name}: got it` : `Mark ${i.name} as got`}>{#if i.got}<Icon name="check" size={16} />{/if}</button>
          <div class="txt">
            <b>{i.name}</b>
            {#if sub(i)}<small>{sub(i)}</small>{/if}
            {#each i.lines as l}<small>{l.line} <span class="from">{l.from}</span></small>{/each}
            {#if i.why === 'out' && i.lines.length}<small class="warn">Your pantry has run out</small>{/if}
            {#if i.low && i.lines.length}<small class="warn">Your pantry is running low</small>{/if}
          </div>
          <select class="where" value={g.s.id} onchange={e => setStore(i.key, (e.currentTarget as HTMLSelectElement).value as Store)} aria-label={`Where to buy ${i.name}`}>
            {#each STORES as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
          {#if i.lines.length}<button class="btn ghost" onclick={() => haveIt(i)}>Have it</button>
          {:else}<button class="icon-btn" onclick={() => drop(i)} aria-label={`Take ${i.name} off the list`}><Icon name="close" size={18} /></button>{/if}
        </li>
      {/each}
    </ul>
    {/each}
    <p class="hint">The Kroger button shows you the products and prices before anything is added. For Walmart, tell Claude in chat: “fill the cart at Walmart”.</p>
    <div class="foot"><button class="btn primary" onclick={() => go('cart')}><Icon name="basket" size={18} />Fill my Kroger cart</button><button class="btn" onclick={copy}><Icon name="copy" size={18} />Copy the list</button></div>
  {:else if !have.length && !low.length}
    <div class="empty"><b>Nothing to buy</b>Dinners you pick for the week put their ingredients here.</div>
  {:else}
    <div class="empty"><b>You have everything</b>Every ingredient for these dinners is in your pantry or marked as on hand.</div>
  {/if}

  {#if low.length}
    <section class="low">
      <h2 class="store">Running low <small>{low.length}</small></h2>
      <p class="hint">Still in your pantry, so not on the list. Buy more?</p>
      <ul class="rows">
        {#each low as i (i.key)}
          <li>
            <div class="txt"><b>{i.name}</b>{#each i.lines as l}<small>{l.line} <span class="from">{l.from}</span></small>{/each}{#if !i.lines.length}<small>Not needed for this week's dinners</small>{/if}</div>
            {#if i.pantry}<button class="btn ghost" onclick={() => setOut(i.pantry!, false)}>It's fine</button>{/if}
            <button class="btn" onclick={() => needIt(i)}>Buy it</button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if have.length}
    <section class="have">
      <button class="head" onclick={() => (showHave = !showHave)} aria-expanded={showHave}><span class="turn" class:open={showHave}><Icon name="down" size={18} /></span>Already have <span class="count">{have.length}</span></button>
      {#if showHave}
        <ul class="rows">
          {#each have as i (i.key)}
            <li>
              <div class="txt">
                <b>{i.name}</b>
                {#each i.lines as l}<small>{l.line} <span class="from">{l.from}</span></small>{/each}
                <small>{i.why === 'pantry' ? 'In your pantry' : 'Marked as on hand for this shop'}</small>
              </div>
              {#if i.why === 'ticked' && !i.pantry}<button class="btn ghost" onclick={() => keep(i)}>Keep in pantry</button>{/if}
              <button class="btn ghost" onclick={() => needIt(i)}>Buy it</button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
</div></div>

<style>
  .store { font-size: 1rem; font-weight: 700; color: var(--accent); margin: 1.3rem 0 .2rem; }
  .store small { color: var(--dim); font-weight: 500; margin-left: .3rem; }
  .where { flex: none; background: var(--raise); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: .35rem .4rem; font: inherit; font-size: .85rem; max-width: 7.5rem; }
  @media (max-width: 480px) { .where { max-width: 5.4rem; font-size: .78rem; padding: .3rem .2rem; } }
  .hint { color: var(--dim); font-size: .85rem; margin-top: 1rem; max-width: 38rem; }
  .low { margin-top: 1.6rem; } .low .hint { margin: 0; }
  li .btn:not(.ghost) { min-height: 2.1rem; padding: 0 .7rem; font-size: .9rem; flex: none; }
  .page-layer { position: fixed; inset: 0; z-index: 20; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .wrap { max-width: 46rem; margin: 0 auto; padding: 0 1rem 6rem; }
  header { position: sticky; top: 0; z-index: 3; background: var(--bg); display: flex; align-items: center; gap: .3rem; padding: calc(env(safe-area-inset-top) + .6rem) 0 .5rem; margin-left: -.4rem; }
  h1 { font-size: 1.45rem; font-weight: 700; flex: 1; min-width: 0; }
  h1 small { color: var(--dim); font-size: .85rem; font-weight: 400; margin-left: .4rem; white-space: nowrap; }
  @media (max-width: 480px) { .wide { display: none; } }
  .lead { color: var(--dim); line-height: 1.5; margin: .4rem 0 1rem; }
  .lead b { color: var(--text); font-weight: 600; }
  .link { color: var(--accent); font-weight: 500; }
  .add { display: flex; gap: .5rem; margin-bottom: .6rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  .rows li { display: flex; align-items: flex-start; gap: .7rem; padding: .7rem 0; border-bottom: 1px solid var(--line); }
  .tick { flex: none; width: 1.7rem; height: 1.7rem; margin-top: .1rem; border-radius: 8px; border: 2px solid var(--dim); display: grid; place-items: center; }
  .tick.on { background: var(--ok); border-color: var(--ok); color: #0f1a11; }
  .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .1rem; }
  .txt b { font-weight: 600; overflow-wrap: anywhere; }
  .txt b::first-letter { text-transform: uppercase; }
  .txt small { color: var(--dim); font-size: .82rem; line-height: 1.35; overflow-wrap: anywhere; }
  .from { opacity: .7; }
  .from::before { content: "· "; }
  .warn { color: var(--accent) !important; }
  li.got .txt b { color: var(--dim); text-decoration: line-through; }
  li .btn.ghost { min-height: 2.1rem; padding: 0 .6rem; font-size: .9rem; flex: none; }
  .foot { margin-top: 1.1rem; display: flex; flex-wrap: wrap; gap: .6rem; }
  .have { margin-top: 2rem; }
  .head { display: flex; align-items: center; gap: .35rem; width: 100%; min-height: 2.6rem; border-bottom: 1px solid var(--line); font-weight: 600; text-align: left; }
  .count { color: var(--dim); font-weight: 400; font-size: .85rem; }
  .turn { color: var(--dim); transform: rotate(-90deg); transition: transform .15s; }
  .turn.open { transform: none; }
</style>
