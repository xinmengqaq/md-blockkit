import type { EditorSelection } from '../selection/selectionRange'
import type { InlineFormatState } from '../selection/inlineFormat'

export type TextContextMenuState = {
  kind: 'text'
  x: number
  y: number
  selection: EditorSelection
  formats: InlineFormatState
  returnFocus: HTMLElement | null
}

export type BlockContextMenuState =
  | {
      kind: 'block'
      x: number
      y: number
      blockId: string
      returnFocus: HTMLElement | null
    }
  | {
      kind: 'selection'
      x: number
      y: number
      returnFocus: HTMLElement | null
    }

export type EditorContextMenuState = TextContextMenuState | BlockContextMenuState

export type DismissContextMenuOptions = {
  keepSelection?: boolean
  restoreFocus?: boolean
}

export const contextMenuInteractiveSelector = [
  '.block-editor__context-menu',
  '.block-editor__block-menu',
  '.block-editor__block-toolbar',
  '.block-editor__block-handle',
  '.block-editor__insert-menu',
  '.block-editor__insert-button',
  '.block-editor__slash-menu',
  '.block-editor__selection-toolbar',
  '.block-editor__image-toolbar',
  '.block-editor__table-menu',
  '.block-editor__utility-bar',
  '.block-editor__shortcut-drawer',
].join(', ')

export const codeNativeContextMenuSelector = [
  '.block-editor__code-viewport',
  '.block-editor__code-input',
  '.block-editor__code-highlight',
  '.block-editor__code-textarea',
].join(', ')

const findBlockElement = (editor: HTMLElement, blockId: string) =>
  Array.from(editor.querySelectorAll<HTMLElement>('[data-block-id]')).find(
    (element) => element.dataset.blockId === blockId,
  )

export const resolveBlockReturnFocus = (
  editor: HTMLElement,
  blockId: string,
  target: Element,
): HTMLElement | null => {
  const active = document.activeElement
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    editor.contains(active)
  ) {
    return active
  }
  const block =
    findBlockElement(editor, blockId) ??
    target.closest<HTMLElement>('[data-block-id]')
  const focusable = block?.querySelector<HTMLElement>(
    '[data-editor-input], .block-editor__code-textarea, [data-block-focus-target], button',
  )
  return focusable ?? block ?? null
}
