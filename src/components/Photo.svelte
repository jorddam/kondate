<script lang="ts">
  import { TINTS } from '../lib/types'
  import { isRepo, pictureUrl } from '../lib/images'
  // A recipe's picture. With no picture, or one that will not load, it shows the recipe's first letter on a tint
  // picked from its name, so every recipe keeps a recognisable tile.
  // A picture kept in the data repository is fetched only when its tile comes near the screen.
  let { src = '', name = '', eager = false, onfail }: { src?: string; name?: string; eager?: boolean; onfail?: () => void } = $props()
  let failed = $state('')
  let shown = $state('')                 // the address the <img> uses, once known
  let near = $state(false)
  let box: HTMLElement | undefined = $state()
  const tint = $derived.by(() => { let h = 0; for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0; return TINTS[h % TINTS.length] })
  const letter = $derived((name.match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase())
  const fail = (s: string) => { failed = s; onfail?.() }

  $effect(() => {
    if (!box || eager || !isRepo(src)) { near = true; return }
    near = false
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near = true; io.disconnect() } }, { rootMargin: '400px' })
    io.observe(box)
    return () => io.disconnect()
  })
  $effect(() => {
    const want = src
    shown = ''
    if (!want) return
    if (!isRepo(want)) { shown = want; return }
    if (!near) return
    let live = true
    pictureUrl(want).then(u => { if (live) shown = u }, () => { if (live) fail(want) })
    return () => { live = false }
  })
</script>

<div class="photo" bind:this={box}>
  {#if src && failed !== src && shown}
    <img src={shown} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onerror={() => fail(src)} />
  {:else}
    <div class="blank" style:--tint={tint} aria-hidden="true"><span>{letter}</span></div>
  {/if}
</div>

<style>
  .photo, img, .blank { width: 100%; height: 100%; display: block; }
  img { object-fit: cover; background: var(--raise); }
  .blank { display: grid; place-items: center; background: color-mix(in srgb, var(--tint) 16%, var(--panel)); color: color-mix(in srgb, var(--tint) 70%, var(--text)); }
  .blank span { font-size: clamp(2rem, 30cqw, 5rem); font-weight: 700; line-height: 1; opacity: .8; }
</style>
