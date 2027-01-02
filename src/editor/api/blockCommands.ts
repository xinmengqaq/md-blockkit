import { parseMarkdownToBlocks } from '@/markdown/parseMarkdown'
import { createBlockId } from '@/model/ids'
import { findBlockPath, getBlockAtPath } from '@/model/commands/textEdit'
import type { EditorBlock } from '@/model/types'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { SelectionReadResult } from '../selection/selectionSnapshot'
import type {
  DocumentEditorHandle,
  EditorBlockInput,
  EditorBlockRef,
  EditorFocusTarget,
  EditorInsertionTarget,
} from './types'

const parseInput = (input: EditorBlockInput): EditorBlock[] => {
  if (!input || typeof input !== 'object') return []
  if ('type' in input && input.type === 'code') {
    const info = input.info ?? input.language ?? ''
    if (
      typeof input.code !== 'string' ||
      typeof info !== 'string' ||
      /[\r\n]/.test(info)
    )
      return []
    const [, language, infoSuffix] = /^(\S+)(.*)$/.exec(info.trimStart()) ?? []
    if (input.language && language !== input.language) return []
    return [
      {
        id: createBlockId(),
        type: 'code',
        code: input.code,
        language,
        infoSuffix,
      },
    ]
  }
  if (
    !('markdown' in input) ||
    typeof input.markdown !== 'string' ||
    !input.markdown.trim()
  )
    return []
  const blocks = parseMarkdownToBlocks(input.markdown)
  return blocks.length === 1 ? blocks : []
}

// 只复制路径上的 details，保留其他块和扩展数据。
const spliceAtPath = (
  blocks: EditorBlock[],
  [index, ...rest]: number[],
  position: EditorInsertionTarget['position'],
  inserted: EditorBlock[],
): EditorBlock[] => {
  const next = blocks.slice()
  const parent = blocks[index]
  if (rest.length && parent.type === 'details') {
    next[index] = {
      ...parent,
      blocks: spliceAtPath(parent.blocks, rest, position, inserted),
    }
  } else {
    next.splice(
      position === 'after' ? index + 1 : index,
      position === 'replace' ? 1 : 0,
      ...inserted,
    )
  }
  return next
}

export const createBlockCommands = (
  instance: string,
  current: () => BlockEditorModel | null,
  read: () => SelectionReadResult,
  flush: () => void,
) => {
  const resolve = (model: BlockEditorModel, ref: EditorBlockRef) =>
    ref?.instance === instance && ref.revision === model.getContentRevision()
      ? findBlockPath(model.blocksRef.current, ref.id)
      : null

  const captureBlockTarget = (ref?: EditorBlockRef): EditorBlockRef | null => {
    const model = current()
    if (!model) return null
    if (ref !== undefined) return resolve(model, ref) ? ref : null
    const selection = read()
    if (selection.status !== 'inside') return null
    return Object.freeze({
      instance,
      revision: model.getContentRevision(),
      id: selection.snapshot.blockId,
    })
  }

  const captureInsertionTarget = (
    ref?: EditorBlockRef,
    position: 'before' | 'after' = 'after',
  ) => {
    const block = captureBlockTarget(ref)
    return block ? Object.freeze({ block, position }) : null
  }

  const insert = (blocks: EditorBlock[], target?: EditorInsertionTarget) => {
    const model = current()
    if (!model || !blocks.length) return false
    const document = model.blocksRef.current
    let next: EditorBlock[]
    if (target === undefined) {
      const last = document.at(-1)
      next =
        document.length === 1 && last?.type === 'paragraph' && !last.html
          ? blocks
          : [...document, ...blocks]
    } else {
      if (!target || !['before', 'after', 'replace'].includes(target.position))
        return false
      const path = resolve(model, target.block)
      if (!path) return false
      next = spliceAtPath(document, path, target.position, blocks)
    }
    model.clearBlockSelection()
    model.closeSlashMenu()
    model.closeInsertMenu()
    model.commit(next)
    flush()
    return true
  }

  const focusTargets = new WeakMap<EditorFocusTarget, () => boolean>()
  const captureFocus = (): EditorFocusTarget | null => {
    const model = current()
    const selection = read()
    if (!model || selection.status !== 'inside') return null
    const {
      element,
      range,
      selection: { start, end },
      path,
    } = selection.snapshot
    const original = getBlockAtPath(model.blocksRef.current, path)
    const saved = range?.cloneRange()
    const token = Object.freeze({}) as EditorFocusTarget
    focusTargets.set(token, () => {
      const active = current()
      if (!active?.editorRef.current?.contains(element) || !original)
        return false
      const livePath = findBlockPath(active.blocksRef.current, original.id)
      if (
        !livePath ||
        getBlockAtPath(active.blocksRef.current, livePath) !== original
      )
        return false
      if (
        saved &&
        (!element.contains(saved.startContainer) ||
          !element.contains(saved.endContainer))
      )
        return false
      element.focus({ preventScroll: true })
      if (element instanceof HTMLTextAreaElement)
        element.setSelectionRange(start, end)
      else if (saved) {
        const selection = element.ownerDocument.getSelection()
        if (!selection) return false
        selection.removeAllRanges()
        selection.addRange(saved.cloneRange())
      }
      return element.ownerDocument.activeElement === element
    })
    return token
  }

  return {
    captureBlockTarget,
    captureInsertionTarget,
    captureFocus,
    restoreFocus: (token) => focusTargets.get(token)?.() ?? false,
    insertBlock: (input, target) => insert(parseInput(input), target),
    replaceBlock: (block, input) =>
      insert(parseInput(input), { block, position: 'replace' }),
    insertMarkdown: (markdown, target) =>
      typeof markdown === 'string' &&
      !!markdown.trim() &&
      insert(parseMarkdownToBlocks(markdown), target),
  } satisfies Partial<DocumentEditorHandle>
}
