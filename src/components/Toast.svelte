<script lang="ts">
  import { dismissUndo, undo, undoState, status } from '../lib/store.svelte'
  import { ui } from '../lib/ui.svelte'
</script>

{#if status.error}
  <div class="toast err" role="alert">{status.error}<button onclick={() => (status.error = '')}>OK</button></div>
{:else if undoState.current}
  <div class="toast" role="status">{undoState.current.label}<button onclick={undo}>Undo</button><button class="x" onclick={dismissUndo} aria-label="Dismiss">×</button></div>
{:else if ui.notice}
  <div class="toast" role="status">{ui.notice}</div>
{/if}

<style>
  .toast { position: fixed; z-index: 60; left: 50%; transform: translateX(-50%); bottom: calc(env(safe-area-inset-bottom) + var(--kb) + 5.500rem); max-width: min(30rem, 92vw);
    background: var(--raise); border: 1px solid var(--line); border-radius: 12px; padding: .65rem .9rem; display: flex; align-items: center; gap: .9rem;
    box-shadow: 0 6px 24px rgba(0, 0, 0, .4); font-size: .95rem; }
  .toast.err { border-color: var(--warn); }
  button { color: var(--accent); font-weight: 600; }
  .x { color: var(--dim); font-size: 1.2rem; line-height: 1; }
</style>
