<script lang="ts">
  import { data, exportBackup, importBackup, status, today } from '../lib/store.svelte'
  import { dupGroups } from '../lib/queries'
  import { ui, go, back, notify, stopSelecting } from '../lib/ui.svelte'
  import { connect, DEFAULT_REPO, disconnect, syncNow, syncStatus } from '../lib/syncer.svelte'
  import { aiKey, aiModel, setAiKey, setAiModel, MODELS, DEFAULT_MODEL } from '../lib/ai'
  import { cleanUrl, disconnectKroger, helperPass, helperSet, helperStatus, helperUrl, newPass, saveHelper } from '../lib/kroger'
  import Icon from '../components/Icon.svelte'

  const d = $derived(data())
  const dupes = $derived(dupGroups(d.recipes).size)
  let file: HTMLInputElement | undefined = $state()
  let repo = $state(DEFAULT_REPO), token = $state(''), trying = $state(false), problem = $state('')
  async function link() { trying = true; problem = await connect(repo, token); trying = false; if (!problem) { token = ''; notify('Sync is on') } }
  // the assistant's key: kept on this device only, shown by its last four characters
  let key = $state(''), savedKey = $state(aiKey()), model = $state(aiModel())
  const listed = $derived(MODELS.some(m => m.id === model))
  function keepKey() { setAiKey(key); savedKey = aiKey(); key = ''; if (savedKey) notify('The assistant is ready') }
  function dropKey() { setAiKey(''); savedKey = ''; notify('The key was removed from this device') }
  function pickModel(m: string) { model = m; setAiModel(m || DEFAULT_MODEL) }
  // the Kroger helper: its address and passphrase, on this device only
  let hUrl = $state(''), hPass = $state(''), hSet = $state(helperSet()), hNote = $state(''), hBusy = $state(false)
  async function copyPass(p: string) { try { await navigator.clipboard.writeText(p); notify('Passphrase copied') } catch { notify('This browser would not copy it') } }
  function makePass() { hPass = newPass(); void copyPass(hPass) }
  async function keepHelper() {
    const u = cleanUrl(hUrl); if (!u) { hNote = 'That is not a web address. It looks like kondate-kroger.yourname.workers.dev.'; return }
    hBusy = true; hNote = ''; saveHelper(u, hPass)
    try { await helperStatus(); hSet = true; hUrl = hPass = ''; notify('The Kroger helper works') } catch (e) { hNote = (e as Error).message; saveHelper('', '') } finally { hBusy = false }
  }
  function dropHelper() { saveHelper('', ''); hSet = false }
  async function cutKroger() { try { await disconnectKroger(); notify('Kroger is disconnected') } catch (e) { hNote = (e as Error).message } }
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

  <section class="group"><div class="head">Assistant</div>
    <p class="note">The assistant reads photos into the pantry, suggests what to cook from your recipes, and reads a recipe from a page. It uses your own Anthropic API key, and each request is charged to that account.</p>
    {#if savedKey}
      <div class="row"><span class="grow">A key is saved on this device<small>ends in {savedKey.slice(-4)}</small></span><button class="btn ghost" onclick={dropKey}>Remove</button></div>
    {:else}
      <label class="stack"><span>API key</span><input type="password" bind:value={key} placeholder="sk-ant-…" autocomplete="off" spellcheck="false" /></label>
      <p class="note">Make one in the Claude Console (platform.claude.com) under API keys. It stays in this browser: it is not synced and never goes into your repository.</p>
      <div class="row"><span class="grow"></span><button class="btn primary" onclick={keepKey} disabled={!key.trim()}>Save the key</button></div>
    {/if}
    <div class="row"><span class="grow">Model<small>{MODELS.find(m => m.id === model)?.note ?? 'A model id you typed'}</small></span>
      <select class="model" value={listed ? model : 'other'} onchange={e => pickModel(e.currentTarget.value === 'other' ? '' : e.currentTarget.value)} aria-label="Model">
        {#each MODELS as m (m.id)}<option value={m.id}>{m.id}</option>{/each}
        {#if !listed}<option value="other">{model}</option>{/if}
      </select></div>
    <div class="row"><span class="grow"></span><button class="btn" onclick={() => go('ai')}>Open the assistant</button></div>
  </section>

  <section class="group"><div class="head">Kroger</div>
    <p class="note">Adds your shopping list to your Kroger cart. It goes through a small helper that you run on Cloudflare; Claude chooses the products with the key above.</p>
    {#if hSet}
      <div class="row"><span class="grow">The helper is set on this device<small>{helperUrl().replace('https://', '')}</small></span><button class="btn ghost" onclick={dropHelper}>Remove</button></div>
      <div class="row"><span class="grow">Passphrase<small>For setting up another device</small></span><button class="btn" onclick={() => copyPass(helperPass())}>Copy</button></div>
      <div class="row"><span class="grow">Kroger account<small>Disconnecting applies to all your devices</small></span><button class="btn ghost" onclick={cutKroger}>Disconnect</button></div>
      <div class="row"><span class="grow"></span><button class="btn" onclick={() => go('cart')}>Open the Kroger cart</button></div>
    {:else}
      <label class="stack"><span>Helper address</span><input type="text" bind:value={hUrl} placeholder="kondate-kroger.yourname.workers.dev" autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
      <label class="stack"><span>Passphrase</span><input type="text" bind:value={hPass} autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
      <p class="note">First device: make a passphrase here and give the same one to Cloudflare as APP_KEY. Other devices: paste the one you have.</p>
      <div class="row"><button class="btn" onclick={makePass}>Make a passphrase</button><span class="grow"></span><button class="btn primary" onclick={keepHelper} disabled={hBusy || !hUrl.trim() || hPass.trim().length < 16}>{hBusy ? 'Checking…' : 'Save and check'}</button></div>
    {/if}
    {#if hNote}<p class="note bad">{hNote}</p>{/if}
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
  .model { width: auto; max-width: 14rem; }
  .row small { display: block; color: var(--dim); font-size: .8rem; }
  .stack { display: block; margin: .5rem 0; }
  .stack span { display: block; color: var(--dim); font-size: .85rem; margin-bottom: .25rem; }
  .build { margin-top: 1.5rem; font-size: .8rem; }
</style>
