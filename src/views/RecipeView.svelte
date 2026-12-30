<script lang="ts">
  import { data, markCooked, usesPantry, removeRecipes, restoreRecipes, setFavorite, setRating } from '../lib/store.svelte'
  import { isHeading, minutes, servingText, totalMin } from '../lib/queries'
  import { ui, back, go } from '../lib/ui.svelte'
  import { usedIn, usesOf } from '../lib/subs'
  import type { Id } from '../lib/types'
  import Icon from '../components/Icon.svelte'
  import Photo from '../components/Photo.svelte'
  import Timers from '../components/Timers.svelte'

  // covered: the cooking view is open on top, so nothing here takes the keyboard
  let { id, covered = false }: { id: Id; covered?: boolean } = $props()
  const r = $derived(data().byId.get(id))
  // ticks while cooking are for this visit only; they are not saved
  let done = $state<Record<number, boolean>>({})
  // a picture that will not load is left out here, so the page does not open on an empty box
  let broken = $state('')
  const times = $derived(r ? ([['Prep', r.prepMin], ['Cook', r.cookMin], ['Other', r.otherMin]] as [string, number | null][]).filter(t => t[1]) : [])
  const link = $derived(r && /^https?:\/\//.test(r.source) ? r.source : '')
  const host = $derived.by(() => { try { return link ? new URL(link).hostname.replace(/^www\./, '') : '' } catch { return '' } })
  // lines that call for another recipe carry a link to it; a link whose line was edited away is still listed at the end
  const alive = (ids: Id[]) => ids.map(i => data().byId.get(i)).filter(x => x && !x.deleted && x.id !== id).map(x => x!)
  const links = $derived(r ? usesOf(r).map(u => ({ line: u.line, to: alive(u.ids), at: r.ingredients.includes(u.line) })).filter(u => u.to.length) : [])
  const linkFor = (line: string) => links.find(u => u.line === line)?.to ?? []
  const loose = $derived([...new Map(links.filter(u => !u.at).flatMap(u => u.to).map(x => [x.id, x])).values()])
  const parents = $derived(r ? usedIn(r.id, data().recipes).sort((a, b) => a.name.localeCompare(b.name)) : [])
  function del() { if (!r) return; removeRecipes([r.id]); back() }
</script>

<div class="page-layer" inert={covered}>
  {#if !r}
    <div class="wrap"><header><button class="icon-btn" onclick={back} aria-label="Back to recipes"><Icon name="left" /></button></header>
      <div class="empty"><b>This recipe is not on this device</b>It may have been removed, or sync has not brought it in yet.</div></div>
  {:else}
    <div class="wrap">
      <header>
        <button class="icon-btn" onclick={back} aria-label="Back to recipes"><Icon name="left" /></button>
        <span class="grow"></span>
        {#if r.deleted}
          <button class="btn primary" onclick={() => restoreRecipes([r.id])}><Icon name="undo" size={18} />Restore</button>
        {:else}
          <button class="icon-btn" class:hot={r.favorite} onclick={() => setFavorite([r.id], !r.favorite)} aria-label="Favorite" aria-pressed={r.favorite}><Icon name="heart" filled={r.favorite} /></button>
          <button class="icon-btn" onclick={() => (ui.editing = { id: r.id })} aria-label="Edit recipe"><Icon name="edit" /></button>
          <button class="icon-btn" onclick={del} aria-label="Delete recipe"><Icon name="trash" /></button>
        {/if}
        <div class="timerline"><Timers /></div>
      </header>

      {#if r.deleted}<p class="gone">This recipe is deleted. Restore it to bring it back to your library.</p>{/if}

      <div class="top" class:nopic={!r.image || broken === r.image}>
        {#if r.image && broken !== r.image}<div class="pic"><Photo src={r.image} name={r.name} eager onfail={() => (broken = r.image)} /></div>{/if}
        <div class="lead">
          <h1>{r.name || 'Untitled recipe'}</h1>
          <div class="facts">
            {#if servingText(r)}<span><b>{servingText(r)}</b>{#if r.servingsEstimated}<small>estimated from the ingredients</small>{/if}</span>{/if}
            {#if totalMin(r)}<span><b>{minutes(totalMin(r))}</b>{#if times.length > 1}<small>{times.map(t => `${t[0].toLowerCase()} ${minutes(t[1]!)}`).join(', ')}</small>{/if}</span>{/if}
            <span><b>{r.cookCount ? `Cooked ${r.cookCount} time${r.cookCount === 1 ? '' : 's'}` : 'Not cooked yet'}</b>{#if r.lastCooked}<small>last on {r.lastCooked}</small>{/if}</span>
          </div>
          <div class="rate" role="group" aria-label="Rating">
            {#each [1, 2, 3, 4, 5] as n (n)}
              <button class:on={r.rating >= n} onclick={() => setRating(r.id, r.rating === n ? 0 : n)} aria-label={`${n} star${n === 1 ? '' : 's'}`} aria-pressed={r.rating === n} disabled={r.deleted}><Icon name="star" filled={r.rating >= n} /></button>
            {/each}
            {#if !r.deleted}<button class="btn cooked" onclick={() => { markCooked(r.id); if (usesPantry(r.id)) ui.used = r.id }}><Icon name="pot" size={18} />Cooked today</button>{/if}
          </div>
          {#if r.steps.length}<button class="btn primary start" onclick={() => go('c-' + r.id)}><Icon name="play" size={18} />Start recipe</button>{/if}
          {#if r.tags.length}<div class="tags">{#each r.tags as t (t)}<span class="chip">{t}</span>{/each}</div>{/if}
          {#if link}<a class="src" href={link} target="_blank" rel="noopener noreferrer"><Icon name="link" size={16} />{host || 'Source'}</a>{:else if r.source}<p class="src dim">{r.source}</p>{/if}
        </div>
      </div>

      {#if r.description}<p class="desc">{r.description}</p>{/if}

      <div class="cols">
        <section class="ing">
          <h2>Ingredients</h2>
          {#if !r.ingredients.length}<p class="dim">No ingredients are listed. Edit the recipe to add them.</p>{/if}
          <ul>
            {#each r.ingredients as line, i (i)}
              {#if isHeading(line)}<li class="head">{line.replace(/:$/, '')}</li>
              {:else}<li><button class:done={done[i]} onclick={() => (done[i] = !done[i])} aria-pressed={!!done[i]}><span class="box">{#if done[i]}<Icon name="check" size={14} />{/if}</span><span>{line}</span></button>
                {#if linkFor(line).length}<div class="uses">{#each linkFor(line) as x (x.id)}<button class="sublink" onclick={() => go(x.id)}><Icon name="link" size={14} />{x.name}</button>{/each}</div>{/if}</li>{/if}
            {/each}
            {#if loose.length}<li class="head">Also calls for</li><li><div class="uses bare">{#each loose as x (x.id)}<button class="sublink" onclick={() => go(x.id)}><Icon name="link" size={14} />{x.name}</button>{/each}</div></li>{/if}
          </ul>
        </section>
        <section class="steps">
          <h2>Method</h2>
          {#if !r.steps.length}<p class="dim">No steps are listed. Edit the recipe to add them.</p>{/if}
          <ol>{#each r.steps as s, i (i)}<li>{s}</li>{/each}</ol>
          {#if r.notes}<h2 class="sub">Notes</h2><p class="notes">{r.notes}</p>{/if}
          {#if parents.length}<h2 class="sub">Used in</h2><div class="uses bare parents">{#each parents as x (x.id)}<button class="sublink" onclick={() => go(x.id)}>{x.name}</button>{/each}</div>{/if}
          {#if r.video}<p><a class="src" href={r.video} target="_blank" rel="noopener noreferrer"><Icon name="link" size={16} />Video</a></p>{/if}
          {#if r.nutrition}<details><summary>Nutrition</summary><p class="notes">{r.nutrition}</p></details>{/if}
        </section>
      </div>
    </div>
  {/if}
</div>

<style>
  .page-layer { position: fixed; inset: 0; z-index: 22; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .wrap { max-width: 68rem; margin: 0 auto; padding: 0 1rem 6rem; }
  header { position: sticky; top: 0; z-index: 3; background: var(--bg); display: flex; flex-wrap: wrap; align-items: center; gap: .15rem; padding: calc(env(safe-area-inset-top) + .6rem) 0 .5rem; margin: 0 -.4rem; }
  .icon-btn.hot { color: var(--warn); }
  .timerline { flex-basis: 100%; padding: .2rem .4rem 0; }
  .start { margin-top: 1rem; min-height: 2.8rem; padding: 0 1.2rem; }
  .gone { background: var(--raise); border: 1px solid var(--line); border-radius: 10px; padding: .6rem .8rem; margin-bottom: 1rem; color: var(--dim); }
  .top { display: grid; gap: 1.1rem; }
  .pic { aspect-ratio: 4 / 3; border-radius: 14px; overflow: hidden; background: var(--panel); container-type: inline-size; max-height: 22rem; width: 100%; }
  @media (min-width: 760px) { .top { grid-template-columns: minmax(0, 20rem) minmax(0, 1fr); gap: 1.8rem; align-items: start; } .top.nopic { grid-template-columns: 1fr; } }
  h1 { font-size: clamp(1.6rem, 4.500vw, 2.3rem); line-height: 1.12; font-weight: 700; letter-spacing: -.015em; overflow-wrap: anywhere; text-wrap: balance; }
  .facts { display: flex; flex-wrap: wrap; gap: .4rem 1.6rem; margin-top: .9rem; }
  .facts span { display: flex; flex-direction: column; }
  .facts b { font-weight: 600; }
  .facts small { color: var(--dim); font-size: .8rem; }
  .rate { display: flex; align-items: center; gap: .1rem; margin-top: .8rem; flex-wrap: wrap; }
  .rate > button:not(.btn) { color: var(--line); padding: .25rem .1rem; }
  .rate > button.on { color: var(--accent); }
  .cooked { margin-left: .8rem; }
  .tags { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .9rem; }
  .src { display: inline-flex; align-items: center; gap: .35rem; margin-top: .8rem; font-size: .9rem; text-decoration: none; overflow-wrap: anywhere; }
  .desc { margin-top: 1.4rem; color: var(--dim); max-width: 44rem; white-space: pre-line; line-height: 1.55; }
  .cols { display: grid; gap: 1.5rem; margin-top: 1.6rem; }
  @media (min-width: 900px) { .cols { grid-template-columns: minmax(0, 21rem) minmax(0, 1fr); gap: 2.6rem; align-items: start; } .ing { position: sticky; top: 6.9rem; max-height: calc(100dvh - 7.7rem); overflow-y: auto; } }
  h2 { font-size: 1.05rem; font-weight: 700; padding-bottom: .5rem; border-bottom: 1px solid var(--line); margin-bottom: .3rem; }
  h2.sub { margin-top: 1.8rem; }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  .ing li button { display: flex; gap: .65rem; align-items: flex-start; text-align: left; width: 100%; padding: .5rem 0; border-bottom: 1px solid var(--line); line-height: 1.35; }
  .ing li button.done span:last-child { color: var(--dim); text-decoration: line-through; }
  .box { flex: none; width: 1.15rem; height: 1.15rem; border: 1.500px solid var(--dim); border-radius: 5px; margin-top: .1rem; display: grid; place-items: center; }
  .done .box { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .ing li:has(.uses) > button { border-bottom: 0; padding-bottom: .2rem; }
  .uses { display: flex; flex-wrap: wrap; gap: .35rem; padding: 0 0 .55rem 1.8rem; border-bottom: 1px solid var(--line); }
  .uses.bare { padding-left: 0; padding-top: .5rem; border-bottom: 0; }
  .ing li .uses .sublink, .sublink { width: auto; display: inline-flex; align-items: center; gap: .3rem; padding: .3rem .65rem; border-radius: 999px; background: var(--raise); border: 1px solid var(--line); color: var(--accent); font-size: .85rem; font-weight: 600; text-align: left; line-height: 1.25; border-bottom: 1px solid var(--line); }
  .sublink:hover { border-color: var(--accent); }
  .parents { max-width: 44rem; }
  .ing li.head { font-weight: 600; color: var(--accent); font-size: .9rem; padding: 1rem 0 .3rem; }
  .ing li.head:first-child { padding-top: .5rem; }
  .steps ol { counter-reset: step; }
  .steps li { counter-increment: step; position: relative; padding: .8rem 0 .8rem 2.6rem; border-bottom: 1px solid var(--line); line-height: 1.55; max-width: 44rem; white-space: pre-line; overflow-wrap: anywhere; }
  .steps li::before { content: counter(step); position: absolute; left: 0; top: .75rem; width: 1.8rem; height: 1.8rem; border-radius: 50%; background: var(--raise); display: grid; place-items: center; font-weight: 600; font-size: .9rem; font-variant-numeric: tabular-nums; }
  .notes { white-space: pre-line; color: var(--dim); max-width: 44rem; line-height: 1.55; padding-top: .5rem; overflow-wrap: anywhere; }
  details { margin-top: 1.4rem; } summary { cursor: pointer; font-weight: 600; }
</style>
