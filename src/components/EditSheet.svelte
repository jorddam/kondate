<script lang="ts">
  import { data, removeRecipes, saveRecipe } from '../lib/store.svelte'
  import { ui, go, notify } from '../lib/ui.svelte'
  import type { Id, Recipe } from '../lib/types'
  import Sheet from './Sheet.svelte'
  // The recipe editor. Only the fields that were changed are saved, so an edit made on another device to a different
  // part of the same recipe is kept.
  // draft: a new recipe the assistant read from a photo or text. It fills the fields; nothing is saved until Save is pressed.
  let { id, draft }: { id: Id | null; draft?: Partial<Recipe> } = $props()
  // svelte-ignore state_referenced_locally: the sheet is made anew for each recipe, so the first value is the one wanted
  const r = data().byId.get(id ?? "")
  // svelte-ignore state_referenced_locally
  const from: Partial<Recipe> | undefined = r ?? draft
  const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
  // steps: a blank line between steps when any step runs over several lines, otherwise one step per line
  const splitSteps = (s: string) => (/\n\s*\n/.test(s) ? s.split(/\n\s*\n/) : s.split('\n')).map(x => x.trim()).filter(Boolean)
  const num = (v: string | number | null) => { const n = parseInt(String(v ?? ''), 10); return Number.isFinite(n) && n > 0 ? n : null }

  let name = $state(from?.name ?? ''), servings = $state<string | number>(from?.servings ?? ''), yieldNote = $state(from?.yieldNote ?? '')
  let prep = $state<string | number>(from?.prepMin ?? ''), cook = $state<string | number>(from?.cookMin ?? ''), other = $state<string | number>(from?.otherMin ?? '')
  let tags = $state((from?.tags ?? []).join(', ')), ingredients = $state((from?.ingredients ?? []).join('\n')), steps = $state((from?.steps ?? []).join('\n\n'))
  let notes = $state(from?.notes ?? ''), description = $state(from?.description ?? ''), source = $state(from?.source ?? ''), image = $state(from?.image ?? '')
  let armed = $state(false)
  const known = $derived(data().tags.map(t => t.name))
  const close = () => { ui.editing = null }

  function save() {
    const next: Partial<Recipe> = {
      name: name.trim(), servings: num(servings), yieldNote: yieldNote.trim(), prepMin: num(prep), cookMin: num(cook), otherMin: num(other),
      tags: tags.split(',').map(t => t.trim()).filter((t, i, a) => t && a.indexOf(t) === i), ingredients: lines(ingredients), steps: splitSteps(steps),
      notes: notes.trim(), description: description.trim(), source: source.trim(), image: image.trim(),
    }
    if (!next.name) { notify('Give the recipe a name first'); return }
    let changed: Partial<Recipe> = next
    if (r) {
      const before = r as unknown as Record<string, unknown>
      changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k]))) as Partial<Recipe>
      // a number typed here is the cook's own, so it stops being marked as an estimate
      if ('servings' in changed) changed.servingsEstimated = false
      if (!Object.keys(changed).length) { close(); return }
    }
    const existing = id                      // closing the sheet clears `id`, so keep what it was
    const saved = saveRecipe(existing, changed)
    close(); notify(existing ? 'Saved' : 'Recipe added')
    if (!existing) go(saved)
  }
  function del() { if (!armed) { armed = true; return } const existing = id; close(); if (existing) removeRecipes([existing]); go('') }
</script>

<Sheet title={id ? 'Edit recipe' : draft ? 'Check the new recipe' : 'New recipe'} onclose={close} tall>
  <form onsubmit={e => { e.preventDefault(); save() }}>
    <label><span>Name</span><input id="ed-name" type="text" bind:value={name} autocomplete="off" /></label>
    <div class="two">
      <label><span>Makes</span><input id="ed-servings" type="number" inputmode="numeric" min="1" bind:value={servings} placeholder="4" /></label>
      <label class="wide"><span>Of what (leave empty for servings)</span><input id="ed-yield" type="text" bind:value={yieldNote} placeholder="tacos, cups, loaves" /></label>
    </div>
    <div class="three">
      <label><span>Prep, min</span><input id="ed-prep" type="number" inputmode="numeric" min="0" bind:value={prep} /></label>
      <label><span>Cook, min</span><input id="ed-cook" type="number" inputmode="numeric" min="0" bind:value={cook} /></label>
      <label><span>Other, min</span><input id="ed-other" type="number" inputmode="numeric" min="0" bind:value={other} /></label>
    </div>
    <label><span>Tags, separated by commas</span><input id="ed-tags" type="text" bind:value={tags} autocapitalize="off" list="ed-known" /></label>
    <datalist id="ed-known">{#each known as t (t)}<option value={t}></option>{/each}</datalist>
    <label><span>Ingredients, one per line. End a line with a colon to make it a heading.</span><textarea id="ed-ingredients" rows="9" bind:value={ingredients}></textarea></label>
    <label><span>Method. Leave an empty line between steps.</span><textarea id="ed-steps" rows="10" bind:value={steps}></textarea></label>
    <label><span>Notes</span><textarea id="ed-notes" rows="3" bind:value={notes}></textarea></label>
    <label><span>Introduction</span><textarea id="ed-description" rows="3" bind:value={description}></textarea></label>
    <label><span>Source (book, person or web address)</span><input id="ed-source" type="text" bind:value={source} autocapitalize="off" /></label>
    <label><span>Picture address</span><input id="ed-image" type="text" bind:value={image} autocapitalize="off" placeholder="https://" /></label>
    <div class="foot">
      {#if id}<button type="button" class="btn danger" onclick={del}>{armed ? 'Delete this recipe?' : 'Delete'}</button>{/if}
      <span class="grow"></span>
      <button type="button" class="btn ghost" onclick={close}>Cancel</button>
      <button class="btn primary">{id ? 'Save changes' : 'Add recipe'}</button>
    </div>
  </form>
</Sheet>

<style>
  label { display: block; margin-bottom: .8rem; }
  label span { display: block; color: var(--dim); font-size: .85rem; margin-bottom: .25rem; }
  textarea { resize: vertical; line-height: 1.4; }
  .two { display: grid; grid-template-columns: 6.500rem 1fr; gap: .6rem; }
  .three { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; }
  .foot { display: flex; gap: .5rem; align-items: center; position: sticky; bottom: -1rem; background: var(--panel); padding: .7rem 0 1rem; margin-bottom: -1rem; border-top: 1px solid var(--line); }
</style>
