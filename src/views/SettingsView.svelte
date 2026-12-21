<script lang="ts">
  import { data, exportBackup, importBackup, status, today } from '../lib/store.svelte'
  import { dupGroups } from '../lib/queries'
  import { ui, go, back, notify, stopSelecting } from '../lib/ui.svelte'
  import { connect, DEFAULT_REPO, disconnect, syncNow, syncStatus } from '../lib/syncer.svelte'
  import Icon from '../components/Icon.svelte'

  const d = $derived(data())
  const dupes = $derived(dupGroups(d.recipes).size)
  let file: HTMLInputElement | undefined = $state()
  let repo = $state(DEFAULT_REPO), token = $state(''), trying = $state(false), problem = $state('')
  async function link() { trying = true; problem = await connect(repo, token); trying = false; if (!problem) { token = ''; notify('Sync is on') } }
  const when = $derived(syncStatus.at ? new Date(syncStatus.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '')
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' }))
    a.download = `kondate-backup-${today()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  async function restore() {
    const f = file?.files?.[0]
    if (!f) return
    try { notify(`Read ${await importBackup(await f.text())} recipes from the file`) } catch (e) { status.error = String((e as Error).message || e) }
    if (file) file.value = ''
  }
  function show(mode: 'dupes' | 'trash') { stopSelecting(); ui.filter.q = ''; ui.filter.fav = false; ui.filter.tags = []; ui.filter.mode = mode; go('') }
</script>

<div class="page-layer"><div class="page">
  <header><button class="icon-btn" onclick={back} aria-label="Back to recipes"><Icon name="left" /></button><h1>Settings</h1></header>

  <section class="group"><div class="head">Sync</div>
    {#if syncStatus.on}
      <div class="row"><span class="grow">{syncStatus.error ? 'Sync has a problem' : syncStatus.busy ? 'Syncing…' : when ? 'Synced at ' + when : 'Sync is on'}<small>{syncStatus.repo}</small></span>
        <button class="btn" onclick={() => void syncNow()} disabled={syncStatus.busy}>Sync now</button></div>
      {#if syncStatus.error}<p class="note bad">{syncStatus.error}</p>{/if}
      <div class="row"><span class="grow">This device</span><button class="btn ghost" onclick={disconnect}>Turn sync off here</button></div>
    {:else}
      <p class="note">Sync keeps this device in step with your others through your private GitHub repository. Paste a token that can read and write that repository.</p>
      <label class="stack"><span>Repository</span><input type="text" bind:value={repo} autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
      <label class="stack"><span>Token</span><input type="password" bind:value={token} placeholder="github_pat_…" autocomplete="off" /></label>
      {#if problem}<p class="note bad">{problem}</p>{/if}
      <div class="row"><span class="grow"></span><button class="btn primary" onclick={link} disabled={trying || !token.trim()}>{trying ? 'Checking…' : 'Turn sync on'}</button></div>
    {/if}
  </section>

  <section class="group"><div class="head">Your recipes</div>
    <p class="note">{syncStatus.on ? 'Your recipes are on this device and in your private repository.' : 'Recipes are kept on this device only until sync is turned on. A backup file is the only other copy.'}</p>
    <div class="row"><span class="grow">{d.recipes.length} recipes, {d.tags.length} tags</span></div>
    <div class="row"><span class="grow">Possible duplicates<small>{dupes ? `${dupes} name${dupes === 1 ? '' : 's'} used by more than one recipe` : 'None found'}</small></span><button class="btn" onclick={() => show('dupes')} disabled={!dupes}>Review</button></div>
    <div class="row"><span class="grow">Recently deleted<small>{d.deleted.length ? `${d.deleted.length} can be restored` : 'Nothing deleted'}</small></span><button class="btn" onclick={() => show('trash')} disabled={!d.deleted.length}>Open</button></div>
    <div class="row"><span class="grow">Backup<small>Every recipe in one file</small></span><button class="btn" onclick={download}>Save a backup file</button></div>
    <div class="row"><span class="grow">Read a backup file<small>Adds what is missing and updates what the file has newer. Nothing is removed.</small></span>
      <button class="btn" onclick={() => file?.click()}>Choose file</button>
      <input bind:this={file} type="file" accept="application/json,.json" onchange={restore} hidden />
    </div>
  </section>

  <p class="note build">献立 Kondate · build {__BUILD__.slice(0, 16).replace('T', ' ')}{status.memoryOnly ? ' · not saving: this browser gave the app no storage' : ''}</p>
</div></div>

<style>
  .page-layer { position: fixed; inset: 0; z-index: 20; background: var(--bg); overflow-y: auto; }
  .page > header { margin-left: -.4rem; }
  .row { display: flex; align-items: center; gap: .75rem; min-height: 3.2rem; border-bottom: 1px solid var(--line); flex-wrap: wrap; padding: .4rem 0; }
  .note { color: var(--dim); font-size: .9rem; padding: .7rem 0; }
  .note.bad { color: var(--warn); }
  .row small { display: block; color: var(--dim); font-size: .8rem; }
  .stack { display: block; margin: .5rem 0; }
  .stack span { display: block; color: var(--dim); font-size: .85rem; margin-bottom: .25rem; }
  .build { margin-top: 1.5rem; font-size: .8rem; }
</style>
