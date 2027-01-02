export type BlockType =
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

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

// 插入与转换共用的目标类型；菜单只负责图标和文案
export type BlockTypeChoice = {
  type: BlockType
  level?: HeadingLevel
}

export type TextAlign = 'left' | 'center' | 'right'

export type InsertionTarget = {
  blockId: string
  position: 'before' | 'after'
}

export type BlockSelectionSnapshot = {
  blockIds: string[]
  anchorId: string | null
}

export type EditorBlockBase = {
  id: string
  type: BlockType
}

export type TextBlock = EditorBlockBase & {
  type: 'paragraph' | 'quote'
  html: string
}

export type HeadingBlock = EditorBlockBase & {
  type: 'heading'
  level: HeadingLevel
  html: string
}

export type ListItem = {
  id: string
  html: string
  checked?: boolean
  indent: 0 | 1 | 2
}

export type ListBlock = EditorBlockBase & {
  type: 'unordered-list' | 'ordered-list' | 'task-list'
  items: ListItem[]
}

export type CodeBlock = EditorBlockBase & {
  type: 'code'
  language?: string
  infoSuffix?: string
  code: string
}

export type ImageBlock = EditorBlockBase & {
  type: 'image'
  url: string
  alt?: string
  align: TextAlign
  width?: number
}

export type TableCell = {
  id: string
  html: string
  rowspan: number
  colspan: number
  align: TextAlign
}

export type TableBlock = EditorBlockBase & {
  type: 'table'
  hasHeader: boolean
  columnWidths: string[]
  rows: TableCell[][]
}

export type DividerBlock = EditorBlockBase & {
  type: 'divider'
}

export type DetailsBlock = {
  id: string
  type: 'details'
  summaryHtml: string
  open?: boolean
  blocks: EditorBlock[]
}

export type ExtensionBlock = {
  id: string
  type: 'extension'
  name: string
  data: string
  unplaced?: boolean
}

export type EditorBlock =
  | ExtensionBlock
  | TextBlock
  | HeadingBlock
  | ListBlock
  | CodeBlock
  | ImageBlock
  | TableBlock
  | DetailsBlock
  | DividerBlock
