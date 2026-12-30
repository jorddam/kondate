<script lang="ts">
  import { onMount } from 'svelte'
  import { init } from './lib/store.svelte'
  import { startSync } from './lib/syncer.svelte'
  import { ui, recipeOf } from './lib/ui.svelte'
  import Library from './views/Library.svelte'
  import RecipeView from './views/RecipeView.svelte'
  import CookView from './views/CookView.svelte'
  import SettingsView from './views/SettingsView.svelte'
  import WeekView from './views/WeekView.svelte'
  import ShopView from './views/ShopView.svelte'
  import PantryView from './views/PantryView.svelte'
  import CartView from './views/CartView.svelte'
  import AssistView from './views/AssistView.svelte'
  import UsedSheet from './components/UsedSheet.svelte'
  import EditSheet from './components/EditSheet.svelte'
  import Toast from './components/Toast.svelte'

  onMount(() => {
    void init(import.meta.env.BASE_URL).then(startSync)
    // sheets sit above the on-screen keyboard: --kb is how much of the window the keyboard covers
    const vv = window.visualViewport
    const fit = () => document.documentElement.style.setProperty('--kb', Math.max(0, window.innerHeight - (vv?.height ?? window.innerHeight) - (vv?.offsetTop ?? 0)) + 'px')
    vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit)
    return () => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit) }
  })
</script>

<!-- the library stays mounted under a recipe or Settings, so going back returns to the same place in the list -->
<Library />
<!-- the week page stays underneath a recipe opened from it, the same way the library does -->
{#if ui.route === 'week' || ui.from === 'week'}<WeekView />{/if}
<!-- the recipe page stays under the cooking view too, so its ticks are still there on the way back -->
{#if recipeOf(ui.route)}{#key recipeOf(ui.route)}<RecipeView id={recipeOf(ui.route)} covered={ui.route.startsWith('c-')} />{/key}
  {#if ui.route.startsWith('c-')}<CookView id={recipeOf(ui.route)} />{/if}
{:else if ui.route === 'setup'}<SettingsView />
{:else if ui.route === 'shop'}<ShopView />
{:else if ui.route === 'pantry'}<PantryView />
{:else if ui.route === 'cart'}<CartView />
{:else if ui.route === 'ai'}<AssistView />{/if}
{#if ui.editing}{#key ui.editing?.id}<EditSheet id={ui.editing?.id ?? null} draft={ui.editing?.draft} />{/key}{/if}
{#if ui.used}{#key ui.used}<UsedSheet id={ui.used} />{/key}{/if}
<Toast />
