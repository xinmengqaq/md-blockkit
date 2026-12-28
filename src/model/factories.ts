import type {
  DetailsBlock,
  HeadingBlock,
  HeadingLevel,
  ListItem,
  TableBlock,
  TableCell,
  TextBlock,
} from './types'
import { createBlockId } from './ids'

export const createParagraphBlock = (html = ''): TextBlock => ({
  id: createBlockId(),
  type: 'paragraph',
  html,
})

export const createHeadingBlock = (
  level: HeadingLevel,
  html = '',
): HeadingBlock => ({
  id: createBlockId(),
  type: 'heading',
  level,
  html,
})

export const createListItem = (
  html = '',
  options: Pick<ListItem, 'indent' | 'checked'> = {
    indent: 0,
    checked: undefined,
  },
): ListItem => ({ id: createBlockId(), html, ...options })

export const createTableCell = (html = ''): TableCell => ({
  id: createBlockId(),
  html,
  rowspan: 1,
  colspan: 1,
  align: 'left',
})

export const createDefaultTableBlock = (): TableBlock => ({
  id: createBlockId(),
  type: 'table',
  hasHeader: true,
  columnWidths: ['', '', ''],
  rows: Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () => createTableCell()),
  ),
})

export const createDetailsBlock = (
  summaryHtml = '',
  blocks: DetailsBlock['blocks'] = [createParagraphBlock()],
  open?: boolean,
): DetailsBlock => ({
  id: createBlockId(),
  type: 'details',
  summaryHtml,
  ...(open ? { open: true } : {}),
  blocks,
})

export const DEFAULT_IMAGE_WIDTH = 100
