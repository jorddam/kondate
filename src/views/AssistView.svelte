<script lang="ts">
  // The assistant: three jobs that need Claude. Photos to pantry, what to cook from the library, a recipe from a page.
  // Nothing is changed until Jordan confirms: each answer is shown as a list to tick, or opens in the recipe editor.
  import { addPantry, data, setOut } from '../lib/store.svelte'
  import { AiError, aiKey, aiModel, ask, shrink, type Pic } from '../lib/ai'
  import { PANTRY_SYSTEM, PANTRY_TOOL, PICK_SYSTEM, PICK_TOOL, RECIPE_SYSTEM, RECIPE_TOOL, pantryText, pickText, readPantry, readPicks, readRecipe, recipeText, shelf, type PantryPlan, type Pick } from '../lib/assistant'
  import { ui, back, go, notify } from '../lib/ui.svelte'
  import Icon from '../components/Icon.svelte'

  type Job = 'pantry' | 'cook' | 'recipe'
  const JOBS: { id: Job; name: string; lead: string }[] = [
    { id: 'pantry', name: 'Pantry from photos', lead: 'Photograph the fridge, a shelf, your shopping or a receipt. You choose what goes into the pantry.' },
    { id: 'cook', name: 'What can I cook', lead: 'Picks from your own recipes, by what you feel like and what the pantry holds. It never invents a recipe.' },
    { id: 'recipe', name: 'Add a recipe', lead: 'Photograph a cookbook page or paste the text. It opens in the editor for you to check before it is saved.' },
  ]
  const d = $derived(data())
  let job = $state<Job>(ui.assist)
  let pics = $state<Pic[]>([])
  let said = $state('')
  let pasted = $state('')
  let dinners = $state(true)
  let busy = $state(false)
  let problem = $state('')
  let tokens = $state(0)
  let stop: AbortController | null = null
  let picker = $state<HTMLInputElement>()
  let hasKey = $state(!!aiKey())

  // answers, waiting to be confirmed
  let plan = $state<PantryPlan | null>(null)
  let tick = $state<Record<string, boolean>>({})
  let picks = $state<{ picks: Pick[]; note: string } | null>(null)

  function choose(j: Job) { if (busy) return; job = j; ui.assist = j; problem = ''; plan = null; picks = null }
  async function addPics(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const files = [...(input.files ?? [])].filter(f => f.type.startsWith('image/'))
    input.value = ''
    for (const f of files.slice(0, Math.max(0, 6 - pics.length))) {
      try { pics.push(await shrink(f)) } catch { problem = `"${f.name}" could not be opened as a picture.` }
    }
    if (files.length + pics.length > 6 && pics.length === 6) notify('Six photos at most in one go')
  }
  const ready = $derived(job === 'pantry' ? pics.length > 0 : job === 'recipe' ? pics.length > 0 || pasted.trim().length > 20 : true)

  async function run() {
    if (busy || !ready) return
    busy = true; problem = ''; plan = null; picks = null; tokens = 0
    stop = new AbortController()
    try {
      if (job === 'pantry') {
        const a = await ask<unknown>({ system: PANTRY_SYSTEM, text: pantryText(d.pantry, said), pics, tool: PANTRY_TOOL, signal: stop.signal })
        const p = readPantry(a.value, d.pantry); tokens = a.tokens
        tick = Object.fromEntries([...p.add.map(x => ['a:' + x.name, x.sure] as const), ...p.back.map(x => ['b:' + x.id, true] as const), ...p.out.map(x => ['o:' + x.id, false] as const)])
        plan = p
      } else if (job === 'cook') {
        const s = shelf(d.recipes, d.pantry, d.index, dinners)
        if (!s.ids.length) throw new AiError(dinners ? 'No recipe in your library is tagged Dinner. Turn "Dinners only" off to choose from everything.' : 'Your library is empty.')
        const a = await ask<unknown>({ system: PICK_SYSTEM, text: pickText(s, d.pantry, said), pics, tool: PICK_TOOL, signal: stop.signal })
        picks = readPicks(a.value, s); tokens = a.tokens
      } else {
        const a = await ask<unknown>({ system: RECIPE_SYSTEM, text: recipeText(pasted, pics.length > 0), pics, tool: RECIPE_TOOL, signal: stop.signal })
        const r = readRecipe(a.value); tokens = a.tokens
        if (!r) throw new AiError('No recipe could be read from that. Try a sharper photo, or paste the text.')
        ui.editing = { id: null, draft: r }
      }
    } catch (e) {
      problem = e instanceof AiError ? e.message : 'Something went wrong while reading the answer. Try again.'
    } finally { busy = false; stop = null }
  }
  const chosen = $derived(Object.values(tick).filter(Boolean).length)
  function apply() {
    if (!plan) return
    let n = 0
    for (const x of plan.add) if (tick['a:' + x.name] && addPantry(x.name)) n++
    for (const x of plan.back) if (tick['b:' + x.id]) { setOut(x.id, false); n++ }
    for (const x of plan.out) if (tick['o:' + x.id]) { setOut(x.id, true); n++ }
    notify(n ? `Pantry updated: ${n} change${n === 1 ? '' : 's'}` : 'Nothing was changed')
    plan = null; pics = []; said = ''
  }
  const nameOf = (id: string) => d.byId.get(id)?.name ?? 'Recipe'
</script>

<div class="page-layer"><div class="page">
  <header><button class="icon-btn" onclick={back} aria-label="Back"><Icon name="left" /></button><h1>Assistant</h1></header>

  {#if !hasKey}
    <div class="setup">
      <b>The assistant needs an API key</b>
      <p>It talks to Claude with your own Anthropic API key, which stays on this device. Add it once in Settings.</p>
      <button class="btn primary" onclick={() => go('setup')}>Open Settings</button>
    </div>
  {:else}
    <div class="jobs" role="tablist" aria-label="What to do">
      {#each JOBS as j (j.id)}<button role="tab" aria-selected={job === j.id} class:on={job === j.id} onclick={() => choose(j.id)} disabled={busy}>{j.name}</button>{/each}
    </div>
    <p class="lead">{JOBS.find(j => j.id === job)!.lead}</p>

    <div class="ask">
      <div class="pics">
        {#each pics as p, i (p.url)}
          <div class="pic"><img src={p.url} alt={`Photo ${i + 1}`} /><button onclick={() => pics.splice(i, 1)} aria-label={`Remove photo ${i + 1}`} disabled={busy}><Icon name="close" size={14} /></button></div>
        {/each}
        {#if pics.length < 6}
          <button class="addpic" onclick={() => picker?.click()} disabled={busy}><Icon name="camera" size={22} /><span>{pics.length ? 'Another photo' : job === 'cook' ? 'Add a photo (optional)' : 'Take or choose photos'}</span></button>
        {/if}
        <input bind:this={picker} type="file" accept="image/*" multiple onchange={addPics} hidden />
      </div>

      {#if job === 'recipe'}
        <label class="stack"><span>Or paste the recipe text</span><textarea bind:value={pasted} rows="6" placeholder="Paste a recipe copied from a page or a message" disabled={busy}></textarea></label>
      {:else}
        <label class="stack"><span>{job === 'pantry' ? 'Anything to add? (optional)' : 'What do you feel like? (optional)'}</span>
          <input bind:value={said} maxlength="300" placeholder={job === 'pantry' ? 'This is the spice shelf; the cumin jar is empty' : 'Something soupy and quick, or use up the spinach'} disabled={busy}
            onkeydown={e => { if (e.key === 'Enter') void run() }} /></label>
      {/if}
      {#if job === 'cook'}<label class="check"><input type="checkbox" bind:checked={dinners} disabled={busy} /><span>Dinners only</span></label>{/if}

      <div class="go">
        {#if busy}<button class="btn" onclick={() => stop?.abort()}>Stop</button><span class="dim" role="status">Asking Claude…</span>
        {:else}<button class="btn primary" onclick={run} disabled={!ready}><Icon name="spark" size={18} />{job === 'pantry' ? 'Read the photos' : job === 'cook' ? 'Suggest recipes' : 'Read the recipe'}</button>
          {#if !ready}<span class="dim">{job === 'pantry' ? 'Add at least one photo.' : 'Add a photo or paste the text.'}</span>{/if}{/if}
      </div>
      {#if problem}<p class="bad" role="alert">{problem}</p>{/if}
    </div>

    {#if plan}
      <section class="result" aria-label="Proposed pantry changes">
        {#if !plan.add.length && !plan.back.length && !plan.out.length}
          <p class="none"><b>Nothing new to add</b>Everything it could see is already in your pantry.</p>
        {:else}
          {#if plan.add.length}<h2>Add to the pantry</h2>
            <ul>{#each plan.add as x (x.name)}<li><label><input type="checkbox" bind:checked={tick['a:' + x.name]} /><span>{x.name}</span>{#if !x.sure}<small>not sure</small>{/if}</label></li>{/each}</ul>{/if}
          {#if plan.back.length}<h2>Back in stock</h2>
            <ul>{#each plan.back as x (x.id)}<li><label><input type="checkbox" bind:checked={tick['b:' + x.id]} /><span>{x.name}</span></label></li>{/each}</ul>{/if}
          {#if plan.out.length}<h2>Looks run out</h2>
            <ul>{#each plan.out as x (x.id)}<li><label><input type="checkbox" bind:checked={tick['o:' + x.id]} /><span>{x.name}</span><small>goes on the shopping list</small></label></li>{/each}</ul>{/if}
          <div class="go"><button class="btn primary" onclick={apply} disabled={!chosen}>Update the pantry ({chosen})</button><button class="btn ghost" onclick={() => (plan = null)}>Discard</button></div>
        {/if}
        {#if plan.note}<p class="dim note">{plan.note}</p>{/if}
      </section>
    {/if}

    {#if picks}
      <section class="result" aria-label="Suggested recipes">
        {#if !picks.picks.length}<p class="none"><b>Nothing in your library fits</b>{picks.note || 'Try other words, or turn "Dinners only" off.'}</p>
        {:else}
          <h2>From your library</h2>
          <ul class="picks">{#each picks.picks as p (p.id)}
            <li><button onclick={() => go(p.id)}>
              <b>{nameOf(p.id)}</b>
              {#if p.why}<span>{p.why}</span>{/if}
              <small>{p.cover.total ? `You have ${p.cover.have} of ${p.cover.total} ingredients` : 'No ingredients listed'}{#if p.cover.missing.length}. To buy: {p.cover.missing.slice(0, 8).join(', ')}{p.cover.missing.length > 8 ? `, and ${p.cover.missing.length - 8} more` : ''}{/if}</small>
            </button></li>
          {/each}</ul>
          {#if picks.note}<p class="dim note">{picks.note}</p>{/if}
        {/if}
      </section>
    {/if}

    <p class="foot dim">{tokens ? `That request used ${tokens.toLocaleString()} tokens. ` : ''}Using {aiModel()}. Each request sends Anthropic the photos and text you add here, plus your pantry list and, for suggestions, your recipe names and tags.</p>
  {/if}
</div></div>

<style>
  .page-layer { position: fixed; inset: 0; z-index: 22; background: var(--bg); overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .setup { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 1.2rem; display: grid; gap: .6rem; justify-items: start; margin-top: 1rem; }
  .setup p { color: var(--dim); line-height: 1.5; }
  .jobs { display: flex; gap: .3rem; padding: .25rem; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; margin-top: .4rem; }
  .jobs button { flex: 1; min-height: 2.5rem; padding: .3rem .5rem; border-radius: 9px; font-weight: 500; color: var(--dim); line-height: 1.2; }
  .jobs button.on { background: var(--raise); color: var(--text); font-weight: 600; }
  .lead { color: var(--dim); line-height: 1.5; margin: .9rem .1rem 1rem; }
  .ask { display: grid; gap: .9rem; }
  .pics { display: flex; flex-wrap: wrap; gap: .5rem; }
  .pic { position: relative; width: 6.5rem; height: 6.5rem; border-radius: 12px; overflow: hidden; background: var(--panel); }
  .pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .pic button { position: absolute; top: .25rem; right: .25rem; width: 1.6rem; height: 1.6rem; border-radius: 50%; background: rgba(0, 0, 0, .65); color: #fff; display: grid; place-items: center; }
  .addpic { min-width: 6.5rem; height: 6.5rem; padding: 0 .9rem; border-radius: 12px; border: 1px dashed var(--line); color: var(--dim); display: grid; place-content: center; justify-items: center; gap: .35rem; font-size: .85rem; }
  .addpic:hover:not(:disabled) { color: var(--accent); border-color: var(--accent); }
  .stack { display: grid; gap: .3rem; } .stack > span { font-size: .85rem; color: var(--dim); }
  .check { display: inline-flex; align-items: center; gap: .5rem; } .check input, .result input { width: 1.15rem; height: 1.15rem; padding: 0; accent-color: var(--accent); flex: none; }
  .go { display: flex; align-items: center; gap: .7rem; flex-wrap: wrap; }
  .bad { color: var(--warn); line-height: 1.45; }
  .result { margin-top: 1.6rem; border-top: 1px solid var(--line); padding-top: .4rem; }
  .result h2 { font-size: .95rem; font-weight: 600; color: var(--accent); margin: 1rem 0 .2rem; }
  .result ul { list-style: none; margin: 0; padding: 0; }
  .result li label { display: flex; align-items: center; gap: .65rem; padding: .55rem .1rem; border-bottom: 1px solid var(--line); cursor: pointer; }
  .result li small { color: var(--dim); font-size: .8rem; margin-left: auto; }
  .result .go { margin-top: 1rem; }
  .none { color: var(--dim); padding: 1rem 0; } .none b { display: block; color: var(--text); font-weight: 600; margin-bottom: .2rem; }
  .picks li button { display: grid; gap: .25rem; width: 100%; text-align: left; padding: .8rem .1rem; border-bottom: 1px solid var(--line); line-height: 1.4; }
  .picks li button:hover b { color: var(--accent); }
  .picks b { font-weight: 600; font-size: 1.05rem; } .picks small { color: var(--dim); font-size: .85rem; }
  .note { margin-top: .8rem; }
  .foot { margin-top: 2rem; font-size: .8rem; line-height: 1.5; }
</style>
