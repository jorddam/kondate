<script lang="ts">
  let { name, size = 20, filled = false }: { name: string; size?: number; filled?: boolean } = $props()
  // drawn on a 24 x 24 grid, as outlines in the text colour
  const P: Record<string, string> = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    left: '<path d="M15 6l-6 6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    tag: '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" stroke="none"/>',
    trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
    heart: '<path d="M12 20s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.600 12 20 12 20z"/>',
    star: '<path d="M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.500 6.500l4 4"/>',
    undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a5 5 0 0 1 0 10h-2"/>',
    select: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.300l2.800 2.800L16 9.500"/>',
    week: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 9.500h16M8 3v4M16 3v4M8 13.500h2M12 13.500h2M16 13.500h0M8 16.500h2"/>',
    pot: '<path d="M5 10h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M3 10h18M9 6.500c0-1 1-1 1-2M14 6.500c0-1 1-1 1-2"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1"/><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
    basket: '<path d="M4 10h16l-1.500 9h-13z"/><path d="M8 10l3-6M16 10l-3-6M9.500 13.500v2.500M14.500 13.500v2.500"/>',
    jar: '<rect x="7" y="3.500" width="10" height="3" rx="1"/><path d="M7.500 6.500C6 8 6 9 6 10.500V18a2.500 2.500 0 0 0 2.500 2.500h7A2.500 2.500 0 0 0 18 18v-7.500c0-1.500 0-2.500-1.500-4"/><path d="M9 12.500h6"/>',
    timer: '<circle cx="12" cy="13.500" r="7"/><path d="M12 13.500V9.500M9.500 3h5M12 3v3.500M18.500 7l1-1"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    play: '<path d="M8 5.500v13l10-6.500z"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    list: '<path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01"/>',
    spark: '<path d="M12 3.500l1.800 4.700 4.700 1.800-4.700 1.800L12 16.500l-1.800-4.700L5.500 10l4.700-1.800z"/><path d="M18.500 15.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z"/>',
    camera: '<path d="M4 8.500h3.500L9 6h6l1.500 2.500H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.500a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.500" r="3.500"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  }
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html P[name] ?? ''}</svg>

<style>
  svg { display: block; flex: none; }
</style>
