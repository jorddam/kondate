<script lang="ts" module>
  // where each recipe was left, for this visit: leaving to look at the full page and coming back keeps the place
  const place = new Map<string, number>()
</script>

<script lang="ts">
  // Cooking view: one step at a time, with the step before and the step after, the timers on top, and the screen kept on.
  import { onMount, untrack } from 'svelte'
  import { data, markCooked, usesPantry } from '../lib/store.svelte'
  import { isHeading } from '../lib/queries'
  import { ui, back } from '../lib/ui.svelte'
  import { startTimer } from '../lib/timers.svelte'
  import { durationsIn, spoken } from '../lib/timing'
  import type { Id } from '../lib/types'
  import Icon from '../components/Icon.svelte'
  import Timers from '../components/Timers.svelte'

  let { id }: { id: Id } = $props()
  const r = $derived(data().byId.get(id))
  const steps = $derived(r ? r.steps.map(s => s.trim()).filter(Boolean) : [])
  let at = $state(untrack(() => place.get(id) ?? 0))
  const i = $derived(Math.min(at, Math.max(0, steps.length - 1)))
  const last = $derived(i >= steps.length - 1)
  const offers = $derived(steps[i] ? durationsIn(steps[i]) : [])
  let showList = $state(false)
  let marked = $state(false)
  let root = $state<HTMLDivElement>()

  function to(n: number) { at = Math.max(0, Math.min(steps.length - 1, n)); place.set(id, at); document.querySelector('.cook main')?.scrollTo({ top: 0 }) }
  const next = () => to(i + 1)
  const prev = () => to(i - 1)
  function cooked() { if (r && !marked) { markCooked(r.id); marked = true; if (usesPantry(r.id)) ui.used = r.id } }

  // ---- keep the screen on --------------------------------------------------------------------------------------
  // The Screen Wake Lock: the browser releases it whenever the tab is hidden, so it is asked for again on return.
  let awake = $state<'on' | 'off' | 'none'>('off')
  let lock: WakeLockSentinel | null = null
  let gone = false
  async function hold() {
    if (!('wakeLock' in navigator)) { awake = 'none'; return }
    if (lock || document.visibilityState !== 'visible') return
    try {
      const l = await navigator.wakeLock.request('screen')
      if (gone) { void l.release(); return }
      lock = l; awake = 'on'
      l.addEventListener('release', () => { if (lock === l) { lock = null; awake = 'off' } })
    } catch { awake = 'off' }
  }

  function key(e: KeyboardEvent) {
    if (ui.editing || ui.used || e.metaKey || e.ctrlKey || e.altKey) return
    const el = e.target as HTMLElement | null
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
    const onButton = el?.tagName === 'BUTTON' && !!root?.contains(el)
    if (e.key === ' ' || e.key === 'Spacebar') { if (onButton) return; e.preventDefault(); next() }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); next() }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); prev() }
    else if (e.key === 'Home') { e.preventDefault(); to(0) }
    else if (e.key === 'End') { e.preventDefault(); to(steps.length - 1) }
    else if (e.key === 'Escape') { if (showList) showList = false; else back() }
    else if (e.key === 'i' || e.key === 'I') showList = !showList
  }
  // a button pressed with the mouse or a finger gives up focus, so the space bar goes on turning steps and never presses it again
  function letGo(e: MouseEvent) { if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) root?.focus() }

  onMount(() => {
    root?.focus()   // off the Start button underneath, so the space bar turns steps from the first press
    void hold()
    const seen = () => { if (document.visibilityState === 'visible') void hold() }
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('keydown', key)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', seen)
      window.removeEventListener('keydown', key)
      void lock?.release(); lock = null
    }
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="cook" bind:this={root} tabindex="-1" onclick={letGo}>
  <header>
    <button class="icon-btn" onclick={back} aria-label="Leave the cooking view"><Icon name="close" /></button>
    <h1>{r?.name || 'Recipe'}</h1>
    <span class="awake" class:warn={awake !== 'on'}>{awake === 'on' ? 'Screen stays on' : awake === 'none' ? 'This browser cannot keep the screen on' : 'Screen may dim'}</span>
    {#if r?.ingredients.length}<button class="btn" class:on={showList} onclick={() => (showList = !showList)} aria-pressed={showList}><Icon name="list" size={18} />Ingredients</button>{/if}
  </header>
  <div class="bar"><Timers /></div>
  {#if steps.length}<div class="track" aria-hidden="true"><div style={`width:${((i + 1) / steps.length) * 100}%`}></div></div>{/if}

  <div class="body" class:with={showList}>
    <main>
      {#if !r}
        <div class="empty"><b>This recipe is not on this device</b>It may have been removed, or sync has not brought it in yet.</div>
      {:else if !steps.length}
        <div class="empty"><b>This recipe has no steps</b>Edit the recipe to add its method.</div>
      {:else}
        {#if i > 0}<button class="near" onclick={prev}><span class="tag">Before</span><span class="txt">{steps[i - 1]}</span></button>
        {:else}<div class="near edge"><span class="tag">Start of the recipe</span></div>{/if}

        <section class="now" aria-live="polite">
          <p class="count">Step {i + 1} of {steps.length}</p>
          <p class="text">{steps[i]}</p>
          {#if offers.length}
            <div class="offers">
              {#each offers as s (s)}<button class="btn" onclick={() => startTimer(s, `Step ${i + 1}`)}><Icon name="timer" size={18} />Start {spoken(s)}</button>{/each}
            </div>
          {/if}
        </section>

        {#if !last}<button class="near" onclick={next}><span class="tag">Next</span><span class="txt">{steps[i + 1]}</span></button>
        {:else}
          <div class="near edge end">
            <span class="tag">That is the last step</span>
            <button class="btn" onclick={cooked} disabled={marked}><Icon name="pot" size={18} />{marked ? 'Marked as cooked today' : 'Cooked today'}</button>
          </div>
        {/if}
      {/if}
    </main>

    {#if showList && r}
      <aside aria-label="Ingredients">
        <h2>Ingredients</h2>
        <ul>{#each r.ingredients as line, n (n)}<li class:head={isHeading(line)}>{isHeading(line) ? line.replace(/:$/, '') : line}</li>{/each}</ul>
      </aside>
    {/if}
  </div>

  {#if steps.length}
    <footer>
      <button class="btn" onclick={prev} disabled={i === 0}><Icon name="left" size={18} />Back</button>
      <span class="keys">Space or → for the next step, ← to go back, Esc to leave</span>
      {#if last}<button class="btn primary" onclick={back}>Finish</button>
      {:else}<button class="btn primary" onclick={next}>Next<Icon name="right" size={18} /></button>{/if}
    </footer>
  {/if}
</div>

<style>
  .cook:focus { outline: none; }
  .cook { position: fixed; inset: 0; z-index: 30; background: var(--bg); display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: .5rem; padding: calc(env(safe-area-inset-top) + .5rem) .8rem .35rem .4rem; }
  h1 { flex: 1; min-width: 0; font-size: 1.05rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .awake { font-size: .8rem; color: var(--ok); white-space: nowrap; }
  .awake.warn { color: var(--dim); }
  header .btn { min-height: 2.25rem; padding: 0 .75rem; }
  header .btn.on { border-color: var(--accent); color: var(--accent); }
  .bar { padding: .2rem .9rem .6rem; }
  .track { height: 3px; background: var(--line); flex: none; }
  .track div { height: 100%; background: var(--accent); transition: width .2s ease; }

  .body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
  .body.with { grid-template-columns: minmax(0, 1fr) minmax(15rem, 22rem); }
  main { overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 1rem 1.2rem 1.5rem; display: flex; flex-direction: column; gap: 1.2rem; }
  main > * { width: 100%; max-width: 54rem; margin-inline: auto; }

  .near { display: grid; gap: .3rem; text-align: left; padding: .8rem 1rem; border-radius: 12px; border: 1px solid var(--line); color: var(--dim); }
  button.near:hover { border-color: var(--accent); color: var(--text); }
  .near .tag { font-size: .8rem; font-weight: 600; color: var(--dim); }
  .near .txt { line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-line; overflow-wrap: anywhere; }
  .near.edge { border-style: dashed; }
  .near.end { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }

  .now { flex: 1 0 auto; display: flex; flex-direction: column; justify-content: center; gap: .8rem; padding: .6rem 1rem; }
  .count { color: var(--accent); font-weight: 700; font-variant-numeric: tabular-nums; }
  .text { font-size: clamp(1.3rem, 1.05rem + 1.3vw, 2.1rem); line-height: 1.4; white-space: pre-line; overflow-wrap: anywhere; text-wrap: pretty; }
  .offers { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .4rem; }

  aside { border-left: 1px solid var(--line); overflow-y: auto; padding: 1rem 1.1rem 1.5rem; }
  aside h2 { font-size: 1rem; font-weight: 700; padding-bottom: .5rem; border-bottom: 1px solid var(--line); }
  aside ul { list-style: none; margin: 0; padding: 0; }
  aside li { padding: .45rem 0; border-bottom: 1px solid var(--line); line-height: 1.35; overflow-wrap: anywhere; }
  aside li.head { font-weight: 600; color: var(--accent); font-size: .9rem; padding-top: .9rem; border-bottom: 0; }

  footer { display: flex; align-items: center; gap: .8rem; padding: .6rem .9rem calc(env(safe-area-inset-bottom) + .7rem); border-top: 1px solid var(--line); }
  footer .btn { min-width: 6.5rem; min-height: 2.9rem; }
  .keys { flex: 1; text-align: center; color: var(--dim); font-size: .85rem; }

  @media (max-width: 760px) {
    .body.with { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) minmax(0, 40%); }
    aside { border-left: 0; border-top: 1px solid var(--line); }
    .keys, .awake:not(.warn) { display: none; }
    footer .btn { flex: 1; }
  }
</style>
