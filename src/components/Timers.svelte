<script lang="ts">
  // The kitchen timers, as one row: every timer that is set, then a way to set another.
  // The same row sits at the top of a recipe and of the cooking view; both read the same list.
  import { timers, remaining, isDone, label, startTimer, pauseTimer, resumeTimer, addMinute, removeTimer, renameTimer } from '../lib/timers.svelte'
  import { clock, parseDuration } from '../lib/timing'
  import Icon from './Icon.svelte'

  let adding = $state(false)
  let length = $state('')
  let name = $state('')
  let bad = $state(false)
  let naming = $state('')          // id of the timer whose name is being typed
  let draft = $state('')
  let lengthBox = $state<HTMLInputElement>()

  function open() { adding = true; bad = false; queueMicrotask(() => lengthBox?.focus()) }
  function shut() { adding = false; length = ''; name = ''; bad = false }
  function start(e: Event) {
    e.preventDefault()
    const secs = parseDuration(length)
    if (!secs) { bad = true; lengthBox?.focus(); return }
    startTimer(secs, name); shut()
  }
  function rename(id: string, current: string) { naming = id; draft = current }
  function named() { if (naming) renameTimer(naming, draft); naming = '' }
  const focus = (el: HTMLInputElement) => { el.focus(); el.select() }
</script>

<div class="timers" role="group" aria-label="Timers">
  {#each timers.list as t, i (t.id)}
    {@const done = isDone(t)}
    <div class="timer" class:done class:paused={!t.end} role={done ? 'alert' : undefined}>
      {#if naming === t.id}
        <input class="rename" bind:value={draft} use:focus maxlength="40" placeholder={`Timer ${i + 1}`} aria-label="Timer name"
          onblur={named} onkeydown={e => { if (e.key === 'Enter') named(); else if (e.key === 'Escape') naming = '' }} />
      {:else}
        <button class="name" onclick={() => rename(t.id, t.name)} title="Rename">{label(t, i)}</button>
      {/if}
      <span class="time" aria-live={done ? 'assertive' : 'off'}>{done ? 'Done' : clock(remaining(t))}</span>
      {#if !done}
        {#if t.end}<button class="act" onclick={() => pauseTimer(t.id)} aria-label={`Pause ${label(t, i)}`}><Icon name="pause" size={16} /></button>
        {:else}<button class="act" onclick={() => resumeTimer(t.id)} aria-label={`Resume ${label(t, i)}`}><Icon name="play" size={16} /></button>{/if}
      {/if}
      <button class="act text" onclick={() => addMinute(t.id)} aria-label={`Add a minute to ${label(t, i)}`}>+1</button>
      <button class="act" onclick={() => removeTimer(t.id)} aria-label={`${done ? 'Dismiss' : 'Remove'} ${label(t, i)}`}><Icon name="close" size={16} /></button>
    </div>
  {/each}

  {#if adding}
    <form class="new" onsubmit={start}>
      <input bind:this={lengthBox} bind:value={length} class:bad class="len" inputmode="text" autocomplete="off" placeholder="10 or 1:30" aria-label="Length: minutes, or minutes and seconds"
        oninput={() => (bad = false)} onkeydown={e => { if (e.key === 'Escape') shut() }} />
      <input bind:value={name} class="nm" maxlength="40" autocomplete="off" placeholder="Name (optional)" aria-label="Timer name, optional" onkeydown={e => { if (e.key === 'Escape') shut() }} />
      <button class="btn primary" type="submit">Start</button>
      <button class="icon-btn" type="button" onclick={shut} aria-label="Cancel"><Icon name="close" size={18} /></button>
      {#if bad}<span class="hint" role="alert">Type minutes (10), minutes and seconds (1:30), or a unit (90s, 2h).</span>{/if}
    </form>
  {:else}
    <button class="add" onclick={open}><Icon name="timer" size={18} />{timers.list.length ? 'Add timer' : 'Timer'}</button>
  {/if}
</div>

<style>
  .timers { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; min-width: 0; }
  .timer { display: inline-flex; align-items: center; gap: .15rem; min-height: 2.25rem; padding: 0 .2rem 0 .7rem; border-radius: 999px; background: var(--raise); border: 1px solid var(--line); max-width: 100%; }
  .timer.paused .time { color: var(--dim); }
  .timer.done { background: var(--accent); border-color: var(--accent); color: var(--on-accent); animation: ring 1.2s ease-in-out infinite; }
  @keyframes ring { 50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 35%, transparent); } }
  .name { font-size: .85rem; color: var(--dim); max-width: 11rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  .done .name { color: inherit; }
  .rename { width: 9rem; padding: .15rem .4rem; border-radius: 6px; font-size: .85rem; }
  .time { font-variant-numeric: tabular-nums; font-weight: 700; padding: 0 .35rem 0 .45rem; min-width: 3.1rem; text-align: right; }
  .act { display: inline-grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 50%; color: var(--dim); flex: none; }
  .act.text { font-size: .8rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .act:hover { background: color-mix(in srgb, var(--text) 12%, transparent); color: var(--text); }
  .done .act { color: inherit; }
  .add { display: inline-flex; align-items: center; gap: .35rem; min-height: 2.25rem; padding: 0 .8rem 0 .6rem; border-radius: 999px; border: 1px dashed var(--line); color: var(--dim); font-size: .9rem; font-weight: 500; }
  .add:hover { color: var(--accent); border-color: var(--accent); }
  .new { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; min-width: 0; }
  .new input { padding: .4rem .6rem; min-height: 2.25rem; }
  .len { width: 7.5rem; font-variant-numeric: tabular-nums; }
  .len.bad { border-color: var(--warn); }
  .nm { width: 11rem; }
  .new .btn { min-height: 2.25rem; }
  .new .icon-btn { width: 2.25rem; height: 2.25rem; }
  .hint { flex-basis: 100%; color: var(--warn); font-size: .85rem; }
  @media (max-width: 480px) { .len { width: 6.5rem; } .nm { flex: 1; min-width: 7rem; width: auto; } }
</style>
