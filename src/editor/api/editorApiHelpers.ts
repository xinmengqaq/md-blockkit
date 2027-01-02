import { codeInfo, serializeBlock } from '@/markdown/serializeMarkdown'
import { getPlainTextFromHtml } from '@/html/plainText'
import {
  readTextAtPath,
  type BlockTextLocation,
} from '@/model/commands/textEdit'
import type { EditorBlock } from '@/model/types'
import {
  locateEditableElement,
  type SelectionReadResult,
} from '../selection/selectionSnapshot'
import type {
  EditorDocumentBlock,
  EditorBlockInfo,
  EditorDocumentSnapshot,
  EditorEvent,
  EditorSelectionSnapshot,
} from './types'

export type InputSource = 'type' | 'delete' | 'paste' | 'cut'

export type PendingInput = {
  source: InputSource
  insertedText?: string
}

export type QueuedEvent =
  | ({ type: 'input' } & PendingInput)
  | { type: 'document'; source: 'external' | 'undo' | 'redo' | 'command' }

export const getTargetKey = (target: BlockTextLocation) =>
  target.kind === 'block'
    ? 'block'
    : target.kind === 'list-item'
      ? `list:${target.itemId}`
      : target.kind === 'table-cell'
        ? `cell:${target.cellId}`
        : 'summary'

export const mapInputSource = (inputType: string): InputSource | null => {
  if (inputType === 'deleteByCut') return 'cut'
  if (inputType.startsWith('delete')) return 'delete'
  if (inputType.startsWith('insertFrom')) return 'paste'
  if (inputType.startsWith('insert')) return 'type'
  return null
}

export const diffInsertedText = (before: string, after: string) => {
  let start = 0
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  ) {
    start += 1
  }
  let beforeEnd = before.length
  let afterEnd = after.length
  while (
    beforeEnd > start &&
    afterEnd > start &&
    before[beforeEnd - 1] === after[afterEnd - 1]
  ) {
    beforeEnd -= 1
    afterEnd -= 1
  }
  return after.slice(start, afterEnd)
}

const readTargetText = (target: HTMLElement) =>
  target instanceof HTMLTextAreaElement
    ? target.value
    : (target.textContent ?? '')

export const computeInsertedText = (
  editor: HTMLElement,
  target: HTMLElement,
  blocks: readonly EditorBlock[],
) => {
  const location = locateEditableElement(editor, target, blocks)
  if (!location) return ''
  const raw = readTextAtPath(blocks, location.path, location.target)
  if (raw === null) return ''
  const before =
    location.blockType === 'code' ? raw : getPlainTextFromHtml(raw)
  const after = readTargetText(target)
  if (before === after) return ''
  return diffInsertedText(before, after)
}

const toDocumentBlock = (
  block: EditorBlock,
  path: readonly number[],
  instance: string,
  revision: number,
): EditorBlockInfo => {
  const snapshot = describeBlock(block, path, instance, revision)
  // 不改变 0.2.x 的枚举/JSON 结构，按需序列化 Markdown。
  return Object.defineProperties(snapshot, {
    ref: { value: Object.freeze({ instance, revision, id: block.id }) },
    markdown: { get: () => serializeBlock(block) },
    ...(block.type === 'code' && {
      code: { value: block.code },
      language: { value: block.language ?? '' },
      info: { value: codeInfo(block) },
    }),
  }) as EditorBlockInfo
}

const describeBlock = (
  block: EditorBlock,
  path: readonly number[],
  instance: string,
  revision: number,
): EditorDocumentBlock => {
  switch (block.type) {
    case 'paragraph':
    case 'quote':
      return {
        type: block.type,
        path,
        text: getPlainTextFromHtml(block.html),
      }
    case 'heading':
      return {
        type: 'heading',
        path,
        headingLevel: block.level,
        text: getPlainTextFromHtml(block.html),
      }
    case 'unordered-list':
    case 'ordered-list':
    case 'task-list':
      return {
        type: block.type,
        path,
        text: block.items
          .map((item) => getPlainTextFromHtml(item.html))
          .join('\n'),
      }
    case 'code':
      return { type: 'code', path, text: block.code }
    case 'image':
      return { type: 'image', path, text: block.alt ?? block.url }
    case 'table':
      return {
        type: 'table',
        path,
        text: block.rows
          .map((row) =>
            row
              .map((cell) => getPlainTextFromHtml(cell.html))
              .join('\t'),
          )
          .join('\n'),
      }
    case 'extension':
    case 'divider':
      return { type: block.type, path, text: '' }
    case 'details': {
      const children = block.blocks.map((child, index) =>
        toDocumentBlock(child, [...path, index], instance, revision),
      )
      return {
        type: 'details',
        path,
        text: [
          getPlainTextFromHtml(block.summaryHtml),
          ...children.map((child) => child.text),
        ]
          .filter(Boolean)
          .join('\n'),
        children,
      }
    }
  }
}

export const findDocumentBlockElement = (
  editor: HTMLElement,
  blockId: string,
): HTMLElement | null => {
  const wrappers = editor.querySelectorAll<HTMLElement>(
    '[data-block-id], [data-details-inner-id]',
  )
  for (const wrapper of wrappers) {
    if (
      wrapper.dataset.blockId === blockId ||
      wrapper.dataset.detailsInnerId === blockId
    ) {
      return wrapper
    }
  }
  return null
}

export type DocumentSnapshotCache = {
  revision: number
  snapshot: EditorDocumentSnapshot
}

export const readCachedDocumentSnapshot = (
  revision: number,
  blocks: readonly EditorBlock[],
  cache: DocumentSnapshotCache | null,
  instance: string,
): DocumentSnapshotCache => {
  if (cache && cache.revision === revision) return cache
  return {
    revision,
    snapshot: {
      revision,
      blocks: blocks.map((block, index) => toDocumentBlock(block, [index], instance, revision)),
    },
  }
}

export const toEditorEvent = (
  type: EditorEvent['type'],
  extra: Partial<EditorEvent>,
  result: SelectionReadResult,
  meta: { revision: number; composing: boolean; focused: boolean },
): EditorEvent => {
  const event: EditorEvent = {
    type,
    revision: meta.revision,
    composing: meta.composing,
    focused: meta.focused,
    blockType: null,
    blockPath: null,
    selection: null,
  }
  if (result.status === 'inside') {
    const snapshot = result.snapshot
    event.blockType = snapshot.blockType
    event.blockPath = snapshot.path
    event.selection = {
      start: snapshot.selection.start,
      end: snapshot.selection.end,
      collapsed: snapshot.selection.collapsed,
      atBlockEnd: snapshot.selection.atBlockEnd,
    }
  }
  return { ...event, ...extra }
}

export const toSelectionSnapshot = (
  snapshot: Extract<SelectionReadResult, { status: 'inside' }>['snapshot'],
  meta: {
    token: string
    revision: number
    focused: boolean
    composing: boolean
  },
): EditorSelectionSnapshot => ({
  token: meta.token,
  revision: meta.revision,
  focused: meta.focused,
  editable: snapshot.editable,
  composing: meta.composing,
  block: { type: snapshot.blockType, path: snapshot.path },
  selection: {
    start: snapshot.selection.start,
    end: snapshot.selection.end,
    collapsed: snapshot.selection.collapsed,
    atBlockEnd: snapshot.selection.atBlockEnd,
    textBefore: snapshot.selection.textBefore,
    selectedText: snapshot.selection.selectedText,
    textAfter: snapshot.selection.textAfter,
  },
  formats: { ...snapshot.formats },
})
