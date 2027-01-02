import type {
  DocumentEditorHandle,
  EditorAction,
  EditorActionMenu,
  EditorBlockInfo,
  EditorInsertionTarget,
} from '../api/types'

export type HostItem = { id: string; label: string; run: () => void }

export const createHostActions =
  (
    editor: DocumentEditorHandle,
    actions: readonly EditorAction[] | undefined,
    close: () => void,
  ) =>
  (
    menu: EditorActionMenu,
    ids: readonly string[],
    position: EditorInsertionTarget['position'] = 'after',
    selectedText = '',
  ): HostItem[] => {
    const candidates = actions?.filter((action) => action.menus.includes(menu))
    if (!candidates?.length || !ids.length) return []
    const wanted = new Set(ids)
    const blocks: EditorBlockInfo[] = []
    const collect = (items: readonly EditorBlockInfo[]) => {
      for (const item of items) {
        if (wanted.has(item.ref.id)) blocks.push(item)
        if (item.children) collect(item.children)
      }
    }
    collect(editor.getDocumentSnapshot().blocks)
    if (blocks.length !== wanted.size) return []
    const block = blocks[0]
    const context = { menu, block, blocks, selectedText }
    const insertionTarget = Object.freeze({
      block: blocks[blocks.length - 1].ref,
      position,
    })
    return candidates
      .filter((action) => action.when?.(context) ?? true)
      .map((action) => ({
        id: `host:${action.id}`,
        label: action.label,
        run() {
          if (!editor.captureBlockTarget(block.ref)) return
          const focus = editor.captureFocus()
          close()
          action.run({ ...context, editor, insertionTarget, focus })
        },
      }))
  }
