<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from './Icon.svelte'
  // A panel over the page: rises from the bottom on a phone, sits in the middle on a wide screen.
  let { title = '', onclose, children, tall = false }: { title?: string; onclose: () => void; children: Snippet; tall?: boolean } = $props()
</script>

<!-- each sheet is its own layer, so one opened later always covers the one beneath, backdrop included -->
<div class="layer">
  <div class="backdrop" onclick={onclose} role="presentation"></div>
  <div class="sheet" class:tall role="dialog" aria-modal="true" aria-label={title || 'Dialog'}>
    {#if title}
      <header><h2>{title}</h2><button class="icon-btn" onclick={onclose} aria-label="Close"><Icon name="close" /></button></header>
    {/if}
    <div class="inner">{@render children()}</div>
  </div>
</div>

<style>
  .layer { position: fixed; inset: 0; z-index: 40; }
  .backdrop { position: absolute; inset: 0; background: rgba(0, 0, 0, .5); }
  .sheet { position: absolute; left: 0; right: 0; bottom: var(--kb); background: var(--panel); border-radius: 16px 16px 0 0;
    max-height: calc(100dvh - var(--kb) - env(safe-area-inset-top) - 1.5rem); display: flex; flex-direction: column; box-shadow: 0 -8px 30px rgba(0, 0, 0, .35);
    padding-bottom: env(safe-area-inset-bottom); }
  .sheet.tall { height: calc(100dvh - var(--kb) - env(safe-area-inset-top) - 1.5rem); }
  header { display: flex; align-items: center; padding: .6rem .5rem .2rem 1rem; }
  h2 { flex: 1; font-size: 1.05rem; font-weight: 600; }
  .inner { overflow-y: auto; padding: .75rem 1rem 1rem; -webkit-overflow-scrolling: touch; }
  @media (min-width: 900px) {
    .sheet { left: 50%; right: auto; bottom: auto; top: 12vh; transform: translateX(-50%); width: min(36rem, 92vw); border-radius: 16px; max-height: 76vh; padding-bottom: 0; }
    .sheet.tall { height: auto; }
  }
</style>
