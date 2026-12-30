<script lang="ts">
  // The Kroger cart: choose the rows, let Claude pick products from the store's own search, check them, then add.
  // Nothing reaches the cart before "Add to my Kroger cart" is pressed, and nothing here can order.
  import { onMount } from 'svelte'
  import { data, editList, listId, removePantry, stockPantry, tickGot } from '../lib/store.svelte'
  import { buildList } from '../lib/shopping'
  import { planSubs } from '../lib/subs'
  import { AiError, aiKey, ask } from '../lib/ai'
  import { addToCart, chooseStore, chooseText, CHOOSE_SYSTEM, CHOOSE_TOOL, findStores, gather, keepers, lookups, pantryName, readAlts, subOf, helperSet, helperStatus, HelperError, inTurns, leftAtHome, loginUrl, readChoices, readHave, readTerms, rowsFor, searchWide, stocked, TERMS_SYSTEM, TERMS_TOOL, termsText, toSend, total, type CartLine, type KStore } from '../lib/kroger'
  import { go } from '../lib/ui.svelte'
  import type { Recipe } from '../lib/types'
  import Icon from '../components/Icon.svelte'

  const d = $derived(data())
  const plan = $derived(d.plans.find(p => !p.done) ?? null)
  const meals = $derived(plan ? plan.meals.filter(id => !plan.cooked.includes(id)).map(id => d.byId.get(id)).filter((r): r is Recipe => !!r && !r.deleted) : [])
  const list = $derived(d.lists.get(listId(plan?.id ?? null)))
  const ex = $derived(planSubs(meals, d.byId, plan, d.plans, d.pantry))
  const items = $derived(buildList(ex.cook, d.pantry, list, ex.skip))
  const marked = $derived(rowsFor(items, d.stores, 'kroger'))
  const all = $derived(rowsFor(items, d.stores, 'all'))
  let scope = $state<'' | 'kroger' | 'all'>('')
  const picked = $derived(scope || (marked.length ? 'kroger' : 'all'))
  const rows = $derived(picked === 'kroger' ? marked : all)

  const ready = helperSet() && !!aiKey()
  let phase = $state<'load' | 'connect' | 'store' | 'pick' | 'work' | 'check' | 'add' | 'done'>('load')
  let store = $state<KStore | null>(null)
  let problem = $state(''), step = $state(''), unsure = $state(false)
  let zip = $state(''), stores = $state<KStore[]>([]), looking = $state(false)
  let lines = $state<CartLine[]>([]), added = $state(0), spent = $state(0), missing = $state<string[]>([]), home = $state<string[]>([]), swapped = $state<string[]>([]), shelved = $state<{ id: string; name: string }[]>([])
  const aside = $derived(leftAtHome(lines).length)
  const count = $derived(lines.filter(l => l.on && l.at >= 0).length)
  const say = (e: unknown) => (e instanceof HelperError || e instanceof AiError ? e.message : 'Something went wrong. Try again.')
  const usd = (n: number) => '$' + n.toFixed(2)

  async function load() {
    problem = ''; phase = 'load'
    try { const s = await helperStatus(); store = s.store; phase = !s.connected ? 'connect' : !s.store ? 'store' : 'pick' } catch (e) { problem = say(e) }
  }
  onMount(() => { if (ready) void load() })
  async function connect() { problem = ''; try { location.href = await loginUrl() } catch (e) { problem = say(e) } }
  async function look(e: Event) {
    e.preventDefault(); problem = ''; looking = true
    try { stores = await findStores(zip.trim()); if (!stores.length) problem = 'No Kroger was found near that zip code.' } catch (x) { problem = say(x) } finally { looking = false }
  }
  async function choose(s: KStore) { try { await chooseStore(s); store = s; stores = []; phase = 'pick' } catch (e) { problem = say(e) } }

  async function propose() {
    if (!store || !rows.length) return
    const mine = $state.snapshot(rows), shelf = stocked($state.snapshot(d.pantry)), at = store.id
    problem = ''; phase = 'work'; step = shelf.length ? 'Reading your list and checking your pantry' : 'Reading your list'
    try {
      // one request does both: the words to search for, and what the pantry covers under another name
      const first = (await ask<unknown>({ system: TERMS_SYSTEM, text: termsText(mine, shelf), tool: TERMS_TOOL })).value
      const words = readTerms(first, mine), have = readHave(first, mine, shelf), jobs = lookups(words, readAlts(first, mine, words))
      let n = 0; step = `Looking at Kroger: 0 of ${jobs.length}`
      // a search for a substitute that fails is only a shorter list; one for the thing itself stops the run
      const found = gather(mine.length, jobs, await inTurns(jobs, 4, j => j.sub ? searchWide(j.q, at).catch(() => []) : searchWide(j.q, at), () => { step = `Looking at Kroger: ${++n} of ${jobs.length}` }))
      step = 'Choosing sizes and prices'
      lines = readChoices((await ask<unknown>({ system: CHOOSE_SYSTEM, text: chooseText(mine, found), tool: CHOOSE_TOOL })).value, mine, found, have)
      unsure = false; phase = 'check'
    } catch (e) { problem = say(e); phase = 'pick' }
  }
  async function send() {
    const what = toSend(lines); if (!what.length || phase === 'add') return
    problem = ''; phase = 'add'
    try {
      await addToCart(what)
      const keys = lines.filter(l => l.on && l.at >= 0).map(l => l.key), bought = items.filter(i => keys.includes(i.key))
      const atHome = leftAtHome(lines), homeKeys = atHome.map(l => l.key)
      added = what.length; spent = total(lines); missing = lines.filter(l => !keys.includes(l.key) && !homeKeys.includes(l.key)).map(l => l.name); home = atHome.map(l => `${l.name} (${l.have!.name})`); swapped = lines.filter(l => l.on && subOf(l)).map(l => `${subOf(l)} for ${l.name}`)
      // ticked off the list, so a second press, here or on another device, does not add them twice
      // (and anything the pantry had as low or run out is back in stock)
      // a row bought as a substitute does not restock the pantry item it stood in for: that thing was not bought
      const subbed = lines.filter(l => l.on && subOf(l)).map(l => l.key)
      tickGot(plan?.id ?? null, bought.map(b => subbed.includes(b.key) ? { key: b.key, pantry: null } : b), true)
      // what Claude judged a pantry item goes into the pantry, so later lists leave it off; the done screen can take one back out
      shelved = stockPantry(keepers(lines).filter(l => subOf(l) || !bought.find(b => b.key === l.key)?.pantry).map(pantryName))
      // what the pantry covers goes to "Already have" for this shop, so the list and the next run stop asking
      // (a row from a recipe is marked as on hand; one typed in by hand is simply taken off)
      if (homeKeys.length) { const now = data().lists.get(listId(plan?.id ?? null)), typed = atHome.filter(l => l.key.startsWith('x:')).map(l => l.name)
        editList(plan?.id ?? null, { have: [...new Set([...(now?.have ?? []), ...homeKeys.filter(k => !k.startsWith('x:'))])], extra: (now?.extra ?? []).filter(x => !typed.includes(x)) }) }
      phase = 'done'
    } catch (e) {
      problem = say(e); phase = 'check'
      if (e instanceof HelperError && e.code === 'connect') phase = 'connect'
      else if (e instanceof HelperError && ['net', 'helper', ''].includes(e.code)) unsure = true
    }
  }
</script>

<div class="page-layer"><div class="wrap">
  <header><button class="icon-btn" onclick={() => go('shop')} aria-label="Back to the shopping list"><Icon name="left" /></button><h1>Kroger cart</h1></header>

  {#if !ready}
    <div class="box">
      <b>Two things to set up first</b>
      <p>{helperSet() ? 'The Kroger helper is set on this device.' : 'Add the Kroger helper in Settings, under Kroger.'} {aiKey() ? 'Your Claude key is set.' : 'Add your Claude key in Settings, under Assistant: Claude chooses the products.'}</p>
      <button class="btn primary" onclick={() => go('setup')}>Open Settings</button>
    </div>
  {:else if phase === 'load'}
    {#if problem}<button class="btn" onclick={load}>Try again</button>{:else}<p class="dim" role="status">Checking the Kroger connection…</p>{/if}
  {:else if phase === 'connect'}
    <div class="box">
      <b>Connect your Kroger account</b>
      <p>You sign in on Kroger's own page and allow Kondate to add to your cart. It cannot order, pay or see your account. Once is enough for all your devices.</p>
      <button class="btn primary" onclick={connect}>Connect Kroger</button>
      <p>Just connected, and still seeing this? It can take a minute to show. <button class="link" onclick={load}>Check again</button></p>
    </div>
  {:else if phase === 'store'}
    <div class="box">
      <b>Choose your store</b>
      <p>Prices and stock come from this store. Pick the same one your Kroger account uses for pickup.</p>
      <form onsubmit={look}><input bind:value={zip} inputmode="numeric" maxlength="5" placeholder="Zip code" aria-label="Zip code" /><button class="btn primary" disabled={looking || !/^\d{5}$/.test(zip.trim())}>{looking ? 'Looking…' : 'Find stores'}</button></form>
      <ul class="stores">{#each stores as s (s.id)}<li><button onclick={() => choose(s)}><b>{s.name}</b><small>{s.address}</small></button></li>{/each}</ul>
    </div>
  {:else if phase === 'pick'}
    <p class="at">{store?.name}<small>{store?.address}</small><button class="link" onclick={() => (phase = 'store')}>Change store</button></p>
    <div class="scope" role="radiogroup" aria-label="What to shop for">
      <button role="radio" aria-checked={picked === 'kroger'} class:on={picked === 'kroger'} onclick={() => (scope = 'kroger')} disabled={!marked.length}>Marked Kroger ({marked.length})</button>
      <button role="radio" aria-checked={picked === 'all'} class:on={picked === 'all'} onclick={() => (scope = 'all')}>Everything ({all.length})</button>
    </div>
    <p class="dim">{rows.length ? rows.map(r => r.name).join(', ') + '.' : 'There is nothing left to get.'}</p>
    {#if picked === 'all' && rows.length}<p class="dim">Leaves out what you marked Saraga or Not buying.</p>{/if}
    <button class="btn primary big" onclick={propose} disabled={!rows.length}><Icon name="basket" size={18} />Find these at Kroger</button>
  {:else if phase === 'work'}
    <p class="dim" role="status">{step}…</p>
  {:else if phase === 'check' || phase === 'add'}
    <p class="dim">Nothing is in your cart yet. Untick or change anything, then add.</p>
    {#if lines.some(l => l.on && subOf(l))}<p class="dim">{lines.filter(l => l.on && subOf(l)).length === 1 ? 'One row is a substitute' : `${lines.filter(l => l.on && subOf(l)).length} rows are substitutes`}, marked below. Untick any you would rather find yourself.</p>{/if}
    {#if aside}<p class="dim">{aside === 1 ? 'One row is' : `${aside} rows are`} unticked because your pantry has {aside === 1 ? 'it' : 'them'} under another name. Tick {aside === 1 ? 'it' : 'any'} to buy anyway.</p>{/if}
    <ul class="lines">
      {#each lines as l (l.key)}
        <li class:off={!l.on}>
          <input type="checkbox" bind:checked={l.on} disabled={l.at < 0} aria-label={`Include ${l.name}`} />
          <div class="txt">
            <b>{l.name}</b><small>{l.need}</small>
            {#if l.options.length}
              <select bind:value={l.at} onchange={() => (l.on = l.at >= 0)} aria-label={`Product for ${l.name}`}>
                <option value={-1}>Nothing chosen</option>
                {#each l.options as p, i (i)}{#if !p.sub}<option value={i}>{p.name}, {p.size}: {usd(p.price)}{p.regular && p.regular > p.price ? ' (sale)' : ''}{p.stock === 'LOW' ? ', low stock' : ''}</option>{/if}{/each}
                {#if l.options.some(p => p.sub)}<optgroup label="Substitutes">
                  {#each l.options as p, i (i)}{#if p.sub}<option value={i}>{p.name}, {p.size}: {usd(p.price)}{p.regular && p.regular > p.price ? ' (sale)' : ''}{p.stock === 'LOW' ? ', low stock' : ''}</option>{/if}{/each}
                </optgroup>{/if}
              </select>
            {:else}<small class="warn">Not found at this store, and no substitute either</small>{/if}
            {#if subOf(l)}<small class="swap">Substitute: {subOf(l)} in place of {l.name}{l.options.some(p => !p.sub) ? '' : ', which this store does not have'}.</small>{/if}
            {#if l.at < 0 && l.options.length}<small class="warn">No result looked right. Pick one if you see it.</small>{/if}
            {#if l.note}<small class="warn">{l.note}</small>{/if}
            {#if l.have}<small class="home">{l.have.sure ? `Your pantry has ${l.have.name}${l.have.low ? ', running low' : ''}.` : `Your pantry has ${l.have.name}${l.have.low ? ' (running low)' : ''}, which may do. Untick if so.`}</small>{/if}
          </div>
          {#if l.at >= 0}
            <div class="num"><span class="qty"><button onclick={() => (l.qty = Math.max(1, l.qty - 1))} aria-label={`One less ${l.name}`} disabled={l.qty <= 1}>−</button><b>{l.qty}</b><button onclick={() => (l.qty = Math.min(24, l.qty + 1))} aria-label={`One more ${l.name}`}>+</button></span>
              <span class="price">{l.options[l.at].byWeight ? 'about ' : ''}{usd(l.options[l.at].price * l.qty)}</span></div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if unsure}<p class="warn">The answer got lost, so some items may already be in your cart. Look at kroger.com before you try again.</p>{/if}
    <div class="foot"><button class="btn primary big" onclick={send} disabled={!count || phase === 'add'}>{phase === 'add' ? 'Adding…' : `Add ${count} to my Kroger cart`}</button><span><b>{usd(total(lines))}</b> before tax</span></div>
    <button class="link" onclick={() => (phase = 'pick')} disabled={phase === 'add'}>Start over</button>
  {:else}
    <div class="box">
      <b>{added} {added === 1 ? 'product is' : 'products are'} in your Kroger cart</b>
      <p>About {usd(spent)} before tax. They are ticked off your shopping list. Check the cart and pay on Kroger's site.</p>
      {#if home.length}<p>Left out because your pantry has {home.length === 1 ? 'it' : 'them'}: {home.join(', ')}. {home.length === 1 ? 'It is' : 'They are'} off this week's list too.</p>{/if}
      {#if swapped.length}<p>Substitutes bought: {swapped.join('; ')}.</p>{/if}
      {#if shelved.length}
        <p>Added to your pantry, so later lists leave {shelved.length === 1 ? 'it' : 'them'} off. Tap one to take it back out.</p>
        <ul class="shelf">{#each shelved as p (p.id)}<li><button onclick={() => { removePantry(p.id); shelved = shelved.filter(x => x.id !== p.id) }} aria-label={`Take ${p.name} out of the pantry`}>{p.name} <Icon name="close" size={14} /></button></li>{/each}</ul>
      {/if}
      {#if missing.length}<p>Still to get: {missing.join(', ')}.</p>{/if}
      <a class="btn primary" href="https://www.kroger.com/cart" target="_blank" rel="noopener">Open my Kroger cart</a>
      <button class="btn ghost" onclick={() => go('shop')}>Back to the list</button>
    </div>
  {/if}
  {#if problem}<p class="warn" role="alert">{problem}</p>{/if}
</div></div>

<style>
  .page-layer { position: fixed; inset: 0; z-index: 22; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .wrap { max-width: 46rem; margin: 0 auto; padding: 0 1rem 6rem; }
  header { position: sticky; top: 0; z-index: 3; background: var(--bg); display: flex; align-items: center; gap: .3rem; padding: calc(env(safe-area-inset-top) + .6rem) 0 .5rem; margin-left: -.4rem; }
  h1 { font-size: 1.45rem; font-weight: 700; }
  .dim { color: var(--dim); line-height: 1.5; margin: .6rem 0; }
  .warn { color: var(--warn); line-height: 1.45; margin: .6rem 0; }
  .link { color: var(--accent); font-weight: 500; min-height: 2.2rem; }
  .box { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 1.2rem; display: grid; gap: .7rem; justify-items: start; margin-top: .6rem; }
  .box p { color: var(--dim); line-height: 1.5; }
  .shelf { list-style: none; display: flex; flex-wrap: wrap; gap: .4rem; }
  .shelf button { display: inline-flex; align-items: center; gap: .35rem; min-height: 2.4rem; padding: .3rem .7rem; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font: inherit; cursor: pointer; }
  .shelf button:hover { border-color: var(--accent); }
  .box a { text-decoration: none; }
  .box form { display: flex; gap: .5rem; } .box form input { width: 8rem; }
  .stores { list-style: none; margin: 0; padding: 0; width: 100%; }
  .stores button { display: grid; gap: .1rem; width: 100%; text-align: left; padding: .7rem 0; border-bottom: 1px solid var(--line); } .stores small, .at small { color: var(--dim); font-size: .85rem; }
  .at { display: flex; flex-wrap: wrap; align-items: center; gap: .2rem .7rem; margin: .4rem 0 .8rem; font-weight: 600; } .at small { font-weight: 400; }
  .scope { display: flex; gap: .3rem; padding: .25rem; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; }
  .scope button { flex: 1; min-height: 2.5rem; border-radius: 9px; color: var(--dim); font-weight: 500; } .scope button.on { background: var(--raise); color: var(--text); font-weight: 600; } .scope button:disabled { opacity: .5; }
  .big { min-height: 2.8rem; padding: 0 1.2rem; }
  .lines { list-style: none; margin: 0; padding: 0; }
  .lines li { display: flex; flex-wrap: wrap; align-items: flex-start; gap: .4rem .7rem; padding: .8rem 0; border-bottom: 1px solid var(--line); }
  .lines li.off .txt b, .lines li.off .price { color: var(--dim); }
  .lines input { width: 1.25rem; height: 1.25rem; padding: 0; margin-top: .15rem; accent-color: var(--accent); flex: none; }
  .txt { flex: 1 1 14rem; min-width: 0; display: grid; gap: .2rem; } .txt b::first-letter { text-transform: uppercase; }
  .txt small { color: var(--dim); font-size: .82rem; line-height: 1.35; overflow-wrap: anywhere; } .txt small.warn { color: var(--warn); margin: 0; } .txt small.home { color: var(--accent); } .txt small.swap { color: var(--warn); font-weight: 600; }
  .txt select { width: 100%; min-width: 0; margin-top: .2rem; text-overflow: ellipsis; }
  .num { display: flex; align-items: center; gap: .7rem; margin-left: auto; font-variant-numeric: tabular-nums; }
  .qty { display: inline-flex; align-items: center; border: 1px solid var(--line); border-radius: 999px; } .qty button { width: 2.2rem; height: 2.2rem; font-size: 1.1rem; } .qty button:disabled { opacity: .35; } .qty b { min-width: 1.4rem; text-align: center; }
  .price { min-width: 4rem; text-align: right; font-weight: 600; }
  .foot { position: sticky; bottom: 0; background: var(--bg); display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; padding: .8rem 0 calc(env(safe-area-inset-bottom) + .8rem); }
</style>
