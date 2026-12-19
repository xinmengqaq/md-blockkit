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

export type EditorDocumentBlock = {
  type: EditorBlockType
  headingLevel?: 1 | 2 | 3 | 4
  text: string
  children?: readonly EditorDocumentBlock[]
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
  keys?: string | readonly string[] | null
  label?: string
  group?: string
  order?: number
  showInMenu?: boolean
  run?: (context: EditorShortcutContext) => boolean | void
}

export type EditorShortcutInfo = {
  id: string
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
}
