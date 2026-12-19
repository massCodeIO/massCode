export function createDragGhostElement(
  label: string,
  selectedCount: number,
): HTMLDivElement {
  const el = document.createElement('div')
  el.id = 'ghost'

  if (selectedCount > 1) {
    el.className
      = 'fixed left-[-100%] text-foreground truncate max-w-[200px] flex items-center'

    const badge = document.createElement('span')
    badge.className
      = 'rounded-full bg-primary text-white px-2 py-0.5 text-xs ml-3'
    badge.textContent = String(selectedCount)
    el.appendChild(badge)
  }
  else {
    el.className = 'fixed left-[-100%] text-foreground truncate max-w-[200px]'
    el.textContent = label
  }

  return el
}
