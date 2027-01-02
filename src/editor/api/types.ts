export type EditorBlockType =
  | 'paragraph'
  | 'heading'
  | 'quote'
  | 'unordered-list'
  | 'ordered-list'
  | 'task-list'
  | 'code'
  | 'image'
  | 'table'
  | 'details'
  | 'divider'
  | 'extension'

export type EditorDocumentBlock = {
  type: EditorBlockType
  path: readonly number[]
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6
  text: string
  children?: readonly EditorDocumentBlock[]
}

export type EditorScrollToHeadingOptions = {
  behavior?: 'auto' | 'smooth'
  align?: 'start' | 'center'
}

export type EditorDocumentSnapshot = {
  revision: number
  blocks: readonly EditorDocumentBlock[]
}

export type EditorSelectionToken = string

export type EditorSelectionSnapshot = {
  token: EditorSelectionToken
  revision: number
  focused: boolean
  editable: boolean
  composing: boolean
  block: { type: EditorBlockType; path: readonly number[] } | null
  selection: {
    start: number
    end: number
    collapsed: boolean
    atBlockEnd: boolean
    textBefore: string
    selectedText: string
    textAfter: string
  } | null
  formats: {
    strong: boolean
    em: boolean
    u: boolean
    del: boolean
    code: boolean
    link: boolean
  }
}

export type EditorEvent = {
  type: 'input' | 'selection' | 'composition' | 'focus' | 'blur' | 'document'
  source?:
    | 'type'
    | 'delete'
    | 'paste'
    | 'cut'
    | 'undo'
    | 'redo'
    | 'command'
    | 'external'
  revision: number
  composing: boolean
  focused: boolean
  blockType: EditorBlockType | null
  blockPath: readonly number[] | null
  selection: {
    start: number
    end: number
    collapsed: boolean
    atBlockEnd: boolean
  } | null
  insertedText?: string
}

export type EditorShortcutContext = {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat: boolean
}

export type EditorShortcut = {
  id: string
  /**
   * 键位字符串或按顺序排列的键位数组；null 或空数组禁用内置命令，
   * 省略保持默认。多键条目按顺序表达方向/变体：
   * - block:move：第一键上移，第二键下移
   * - list:indent / table:move-cell：第一键前进/增加，第二键后退/减少
   * - editor:redo / list:exit-empty：任一键触发同一动作
   * block:line-break 不适用于详情摘要（保持单行标题语义）。
   * 多个命令显式绑定到同一键时按实际处理器顺序处理。
   */
  keys?: string | readonly string[] | null
  label?: string
  group?: string
  order?: number
  showInMenu?: boolean
  run?: (context: EditorShortcutContext) => boolean | void
}

export type EditorShortcutInfo = {
  id: string
  /** 解析后的键位；多键顺序语义同 EditorShortcut.keys */
  keys: readonly string[]
  label: string
  group: string
  order: number
  showInMenu: boolean
  source: 'builtin' | 'host'
}

export interface DocumentEditorHandle {
  getDocumentSnapshot(): EditorDocumentSnapshot
  getSelectionSnapshot(): EditorSelectionSnapshot | null
  getShortcuts(): readonly EditorShortcutInfo[]
  insertText(
    text: string,
    options: { expectedToken: EditorSelectionToken },
  ): boolean
  setCaretDecoration(request: {
    token: EditorSelectionToken
    text: string
    className?: string
  }): 'shown' | 'invalid' | 'no-space'
  clearCaretDecoration(): void
  scrollToHeading(
    path: readonly number[],
    options?: EditorScrollToHeadingOptions,
  ): boolean
}
