export const tableMenuInteractiveSelector =
  '.block-editor__table-menu, .block-editor__context-menu'

export const FORMAT_SHORTCUT_IDS = [
  'format:bold',
  'format:italic',
  'format:underline',
  'format:strikethrough',
  'format:link',
] as const

export const isCellTextTarget = (target: EventTarget | null) => {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null
  return Boolean(element?.closest('[data-table-cell-input]'))
}
