import type { BlockSelectionSnapshot, EditorBlock } from './types'

export type EditorHistory = {
  past: EditorBlock[][]
  present: EditorBlock[]
  future: EditorBlock[][]
  pastSelections: Array<BlockSelectionSnapshot | null>
  presentSelection: BlockSelectionSnapshot | null
  futureSelections: Array<BlockSelectionSnapshot | null>
}

export type HistoryCommitOptions = {
  // 同一编辑位置连续提交时用于合并为一步；不传表示独立历史步骤
  historyKey?: string
  // 个别输入控件（如图片替代文本）在失焦或取消前始终保持同一步输入
  mergeWindowMs?: number
}

const typingInputTypes = new Set([
  'insertText',
  'insertCompositionText',
  'deleteContentBackward',
  'deleteContentForward',
  'deleteWordBackward',
  'deleteWordForward',
  'deleteSoftLineBackward',
  'deleteSoftLineForward',
])

// 只有连续的文字输入和删除才合并历史；粘贴、换行、格式和结构变化各自成步
export const isTypingInputType = (inputType: string | undefined) =>
  inputType !== undefined && typingInputTypes.has(inputType)

const caretNavigationKeys = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Tab',
  'Escape',
])

// 光标或焦点移动会结束当前连续输入组
export const isCaretNavigationKey = (key: string) =>
  caretNavigationKeys.has(key)

export const createHistory = (
  blocks: EditorBlock[],
  selection: BlockSelectionSnapshot | null = null,
): EditorHistory => ({
  past: [],
  present: blocks,
  future: [],
  pastSelections: [],
  presentSelection: selection,
  futureSelections: [],
})

export const pushHistory = (
  history: EditorHistory,
  blocks: EditorBlock[],
  selection?: BlockSelectionSnapshot | null,
): EditorHistory => ({
  past: [...history.past, history.present],
  present: blocks,
  future: [],
  pastSelections: [...history.pastSelections, history.presentSelection],
  presentSelection:
    selection === undefined ? history.presentSelection : selection,
  futureSelections: [],
})

// 合并连续输入：保留 past 的第一步，只更新当前内容
export const coalesceHistory = (
  history: EditorHistory,
  blocks: EditorBlock[],
  selection?: BlockSelectionSnapshot | null,
): EditorHistory => ({
  ...history,
  present: blocks,
  future: [],
  futureSelections: [],
  presentSelection:
    selection === undefined ? history.presentSelection : selection,
})

export const setHistorySelection = (
  history: EditorHistory,
  selection: BlockSelectionSnapshot | null,
): EditorHistory => ({
  ...history,
  presentSelection: selection,
})

export const undoHistory = (history: EditorHistory): EditorHistory => {
  const previous = history.past.at(-1)
  if (!previous) {
    return history
  }
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    pastSelections: history.pastSelections.slice(0, -1),
    presentSelection: history.pastSelections.at(-1) ?? null,
    futureSelections: [history.presentSelection, ...history.futureSelections],
  }
}

export const redoHistory = (history: EditorHistory): EditorHistory => {
  const next = history.future[0]
  if (!next) {
    return history
  }
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
    pastSelections: [...history.pastSelections, history.presentSelection],
    presentSelection: history.futureSelections[0] ?? null,
    futureSelections: history.futureSelections.slice(1),
  }
}
