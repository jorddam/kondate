<script lang="ts">
  import { TINTS } from '../lib/types'
  // A recipe's picture. With no picture, or one that will not load, it shows the recipe's first letter on a tint
  // picked from its name, so every recipe keeps a recognisable tile.
  let { src = '', name = '', eager = false, onfail }: { src?: string; name?: string; eager?: boolean; onfail?: () => void } = $props()
  let failed = $state('')
  const tint = $derived.by(() => { let h = 0; for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0; return TINTS[h % TINTS.length] })
  const letter = $derived((name.match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase())
</script>

{#if src && failed !== src}
  <img {src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onerror={() => { failed = src; onfail?.() }} />
{:else}
  <div class="blank" style:--tint={tint} aria-hidden="true"><span>{letter}</span></div>
{/if}

<style>
  img, .blank { width: 100%; height: 100%; display: block; }
  img { object-fit: cover; background: var(--raise); }
  .blank { display: grid; place-items: center; background: color-mix(in srgb, var(--tint) 16%, var(--panel)); color: color-mix(in srgb, var(--tint) 70%, var(--text)); }
  .blank span { font-size: clamp(2rem, 30cqw, 5rem); font-weight: 700; line-height: 1; opacity: .8; }
</style>
