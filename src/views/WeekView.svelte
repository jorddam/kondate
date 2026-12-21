<script lang="ts">
  import { choosePlan, cookMeal, data, dropPlan, finishPlan, swapMeal, today } from '../lib/store.svelte'
  import { covered, GROUP_NAMES, pool, suggest, type Offer } from '../lib/planner'
  import { minutes, servingText, totalMin } from '../lib/queries'
  import { back, go } from '../lib/ui.svelte'
  import type { Group, Id, PlanSet, Recipe } from '../lib/types'
  import Icon from '../components/Icon.svelte'
  import Photo from '../components/Photo.svelte'
  import Sheet from '../components/Sheet.svelte'

  const d = $derived(data())
  const current = $derived(d.plans.find(p => !p.done))
  const past = $derived(d.plans.filter(p => p.done))

  // The sets on offer are kept on this device only, so a reload does not lose them; only the chosen set is saved and synced.
  const KEY = 'kondate.offer'
  let sets = $state<PlanSet[]>([])
  try { const s = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(s)) sets = s } catch { /* start with none */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(sets)) } catch { /* shown until the page closes */ } }
  // an offer is only shown while every recipe in it is still in the library
  const offers = $derived.by((): Offer[] => {
    const ix = d.index; if (!ix) return []
    const out: Offer[] = []
    for (const s of sets) {
      const theme = ix.themes.find(t => t.id === s.theme)
      if (theme && s.recipes.every(id => { const r = d.byId.get(id); return r && !r.deleted })) out.push({ theme, recipes: s.recipes, ...covered(ix, s.recipes) })
    }
    return out
  })
  function roll() {
    if (!d.index) return
    const next = suggest(d.index, d.recipes, d.plans, { today: today(), avoidThemes: sets.map(s => s.theme) })
    sets = next.map(o => ({ theme: o.theme.id, name: o.theme.name, recipes: o.recipes })); keep()
  }
  function choose(o: Offer) {
    choosePlan({ theme: o.theme.id, name: o.theme.name, recipes: o.recipes }, sets)
    sets = []; keep()
  }

  const rec = (id: Id) => d.byId.get(id)
  const meta = (r: Recipe) => [servingText(r), totalMin(r) ? minutes(totalMin(r)) : ''].filter(Boolean).join(', ')
  const cover = $derived(current && d.index ? covered(d.index, current.meals) : null)
  const names = (g: Group[]) => g.map(x => GROUP_NAMES[x]).join(', ')

  // swapping one dinner: other dinners of the same theme, then anything else that was offered alongside
  let swapping = $state<Id | null>(null)
  const choices = $derived.by(() => {
    if (!current || !d.index || !swapping) return []
    const live = new Map(d.recipes.map(r => [r.id, r]))
    const same = pool(d.index, current.theme, live, new Set(), new Set(current.meals))
    const others = current.offered.flatMap(s => s.recipes).filter(id => live.has(id) && !current.meals.includes(id) && !same.includes(id))
    const list = (ids: Id[], from: string) => ids.map(id => live.get(id)!).sort((a, b) => a.name.localeCompare(b.name)).map(r => ({ r, from }))
    return [...list(same, current.name), ...list([...new Set(others)], 'Also offered that week')]
  })
  let armed = $state(false)
  const when = (t: number) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
</script>

<div class="page-layer"><div class="wrap">
  <header><button class="icon-btn" onclick={back} aria-label="Back to recipes"><Icon name="left" /></button><h1>This week</h1></header>

  {#if !d.index}
    <div class="empty"><b>The dinner themes are not on this device yet</b>They arrive with your recipes when sync is on.
      <p><button class="btn primary" onclick={() => go('setup')}>Open Settings</button></p></div>

  {:else if current}
    <section class="plan">
      <p class="kicker">Cooking this week</p>
      <h2>{current.name}</h2>
      {#if cover}<p class="groups">Covers {names(cover.groups).toLowerCase()}{#if cover.missing.length}<span class="miss">. No {names(cover.missing).toLowerCase()} in these dinners.</span>{/if}</p>{/if}
      <ul class="meals">
        {#each current.meals as id (id)}
          {@const r = rec(id)}
          {@const done = current.cooked.includes(id)}
          <li class:done>
            <button class="open" onclick={() => go(id)} disabled={!r || r.deleted}>
              <span class="pic"><Photo src={r?.image} name={r?.name || '?'} /></span>
              <span class="txt"><b>{r && !r.deleted ? r.name : 'This recipe was deleted'}</b>{#if r}<small>{meta(r)}</small>{/if}</span>
            </button>
            <button class="btn ghost" onclick={() => (swapping = id)} disabled={done}>Swap</button>
            <button class="tick" class:on={done} onclick={() => cookMeal(current.id, id)} aria-pressed={done} aria-label={done ? 'Cooked' : 'Mark as cooked'}>{#if done}<Icon name="check" size={18} />{/if}</button>
          </li>
        {/each}
      </ul>
      <div class="foot">
        <button class="btn" onclick={() => go('shop')}><Icon name="basket" size={18} />Shopping list</button>
        <button class="btn primary" onclick={() => { finishPlan(current.id); armed = false }}>{current.cooked.length === current.meals.length ? 'Finish this week' : 'Finish early'}</button>
        <button class="btn ghost danger" onclick={() => { if (!armed) { armed = true; return } dropPlan(current.id); armed = false }}>{armed ? 'Remove this plan?' : 'Remove plan'}</button>
      </div>
      <p class="hint">Finishing keeps the week in your history and lets you plan the next one. Removing it leaves no record.</p>
    </section>

  {:else}
    <section class="ask">
      {#if !offers.length}
        <p class="lead">Three sets of three dinners, each on a different theme, each chosen to cover protein, grains and vegetables. Pick the one you feel like cooking.</p>
        <button class="btn primary big" onclick={roll}>Suggest three sets</button>
      {:else}
        <div class="again"><p class="lead">Pick a set to cook. Dinners you cooked in the last three weeks are left out.</p><button class="btn" onclick={roll}>Suggest three different sets</button></div>
        <div class="sets">
          {#each offers as o (o.theme.id)}
            <article class="set">
              <h2>{o.theme.name}</h2>
              <p class="blurb">{o.theme.blurb}</p>
              <ul>
                {#each o.recipes as id (id)}
                  {@const r = rec(id)!}
                  <li><button class="open" onclick={() => go(id)}>
                    <span class="pic"><Photo src={r.image} name={r.name} /></span>
                    <span class="txt"><b>{r.name}</b><small>{meta(r)}</small></span>
                  </button></li>
                {/each}
              </ul>
              <p class="groups">Covers {names(o.groups).toLowerCase()}{#if o.missing.length}<span class="miss">. No {names(o.missing).toLowerCase()}.</span>{/if}</p>
              <button class="btn primary" onclick={() => choose(o)}>Cook this set</button>
            </article>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if past.length}
    <section class="past">
      <h3>Earlier weeks</h3>
      {#each past as p (p.id)}
        <div class="row"><span class="grow"><b>{p.name}</b><small>{p.meals.map(id => rec(id)?.name || 'deleted recipe').join(', ')}</small></span><span class="dim date">{when(p.createdAt)}</span></div>
      {/each}
    </section>
  {/if}
</div></div>

{#if swapping && current}
  <Sheet title="Swap this dinner for" onclose={() => (swapping = null)}>
    {#if !choices.length}<p class="dim">No other dinners fit this theme.</p>{/if}
    {#each choices as c, i (c.r.id)}
      {#if i === 0 || choices[i - 1].from !== c.from}<p class="from">{c.from}</p>{/if}
      <button class="pick" onclick={() => { swapMeal(current.id, swapping!, c.r.id); swapping = null }}><span class="grow">{c.r.name}</span><small class="dim">{meta(c.r)}</small></button>
    {/each}
  </Sheet>
{/if}

<style>
  .page-layer { position: fixed; inset: 0; z-index: 20; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .wrap { max-width: 72rem; margin: 0 auto; padding: 0 1rem 6rem; }
  header { position: sticky; top: 0; z-index: 3; background: var(--bg); display: flex; align-items: center; gap: .3rem; padding: calc(env(safe-area-inset-top) + .6rem) 0 .5rem; margin-left: -.4rem; }
  h1 { font-size: 1.45rem; font-weight: 700; }
  .lead { color: var(--dim); max-width: 38rem; line-height: 1.5; }
  .ask > .lead { margin: 1.5rem 0 1.2rem; font-size: 1.05rem; color: var(--text); }
  .big { min-height: 3.2rem; padding: 0 1.6rem; font-size: 1.05rem; }
  .again { display: flex; gap: 1rem; align-items: center; justify-content: space-between; flex-wrap: wrap; margin: .5rem 0 1.2rem; }
  .sets { display: grid; gap: 1rem; }
  @media (min-width: 860px) { .sets { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  .set { background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 1.1rem 1.1rem 1.2rem; display: flex; flex-direction: column; min-width: 0; }
  .set h2 { font-size: 1.25rem; font-weight: 700; line-height: 1.2; letter-spacing: -.01em; }
  .blurb { color: var(--dim); font-size: .9rem; margin: .2rem 0 .8rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  .set ul { flex: 1; }
  .set li { border-top: 1px solid var(--line); }
  .open { display: flex; align-items: center; gap: .75rem; text-align: left; padding: .6rem 0; width: 100%; min-width: 0; }
  .pic { flex: none; width: 3.6rem; height: 3.6rem; border-radius: 10px; overflow: hidden; background: var(--raise); container-type: inline-size; }
  .txt { min-width: 0; display: flex; flex-direction: column; }
  .txt b { font-weight: 600; line-height: 1.25; overflow-wrap: anywhere; }
  .txt small, .row small { color: var(--dim); font-size: .8rem; }
  .groups { color: var(--dim); font-size: .85rem; margin: .8rem 0 1rem; line-height: 1.4; }
  .miss { color: var(--accent); }
  .kicker { color: var(--accent); font-weight: 600; font-size: .9rem; margin-top: .8rem; }
  .plan h2 { font-size: clamp(1.6rem, 4.500vw, 2.2rem); font-weight: 700; line-height: 1.12; letter-spacing: -.015em; }
  .plan .groups { margin: .4rem 0 1rem; }
  .meals { max-width: 44rem; }
  .meals li { display: flex; align-items: center; gap: .4rem; border-top: 1px solid var(--line); }
  .meals li:last-child { border-bottom: 1px solid var(--line); }
  .meals .open { flex: 1; padding: .75rem 0; }
  .meals li.done .txt b { color: var(--dim); text-decoration: line-through; }
  .tick { flex: none; width: 2.4rem; height: 2.4rem; border-radius: 50%; border: 2px solid var(--dim); display: grid; place-items: center; margin-left: .2rem; }
  .tick.on { background: var(--ok); border-color: var(--ok); color: #0f1a11; }
  .foot { display: flex; gap: .5rem; margin-top: 1.2rem; flex-wrap: wrap; }
  .hint { color: var(--dim); font-size: .85rem; margin-top: .7rem; max-width: 38rem; }
  .past { margin-top: 2.5rem; max-width: 44rem; }
  .past h3 { font-size: 1rem; font-weight: 700; padding-bottom: .5rem; border-bottom: 1px solid var(--line); }
  .row { display: flex; gap: 1rem; align-items: baseline; padding: .65rem 0; border-bottom: 1px solid var(--line); }
  .row .grow { display: flex; flex-direction: column; }
  .date { font-size: .85rem; white-space: nowrap; }
  .pick { display: flex; gap: .8rem; align-items: baseline; width: 100%; text-align: left; padding: .75rem 0; border-bottom: 1px solid var(--line); }
  .from { color: var(--accent); font-weight: 600; font-size: .85rem; padding: .9rem 0 .2rem; }
  .from:first-child { padding-top: 0; }
  .empty p { margin-top: 1rem; }
</style>
