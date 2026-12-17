const defaultFocusableSelector = 'button[role="menuitem"]:not(:disabled)'

export const getFocusableMenuItems = (
  root: HTMLElement | null,
  selector = defaultFocusableSelector,
) =>
  Array.from(
    root?.querySelectorAll<HTMLButtonElement>(selector) ?? [],
  )

export const moveMenuFocus = (
  root: HTMLElement | null,
  direction: 1 | -1,
  edge?: 'first' | 'last',
  selector = defaultFocusableSelector,
) => {
  const items = getFocusableMenuItems(root, selector)
  if (!items.length) return
  if (edge === 'first') {
    items[0]?.focus()
    return
  }
  if (edge === 'last') {
    items.at(-1)?.focus()
    return
  }
  const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
  const nextIndex =
    currentIndex < 0
      ? direction > 0
        ? 0
        : items.length - 1
      : (currentIndex + direction + items.length) % items.length
  items[nextIndex]?.focus()
}

export const activateMenuButton = (
  root: HTMLElement | null,
  target: EventTarget | null,
) => {
  const active = document.activeElement
  const button =
    target instanceof HTMLButtonElement && root?.contains(target)
      ? target
      : active instanceof HTMLButtonElement && root?.contains(active)
        ? active
        : null
  if (!button || !root?.contains(button) || button.disabled) return false
  button.click()
  return true
}
