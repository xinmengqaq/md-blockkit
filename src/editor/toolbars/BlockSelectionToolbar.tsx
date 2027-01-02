import type { HostItem } from '../actions/hostActions'
import { HostButtons } from '../actions/HostButtons'
import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react-dom'
import {
  Bold,
  Check,
  Code2,
  Copy,
  CopyPlus,
  Italic,
  Move,
  Pilcrow,
  Repeat,
  Scissors,
  Strikethrough,
  Trash2,
  Underline,
  X,
} from 'lucide-react'
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { BulkInlineFormat } from '@/model/commands'
import { canConvertSelectedBlocks } from '@/model/conversion'
import type { BlockTypeChoice, EditorBlock } from '@/model/types'
import { text } from '../text'
import { blockTypeActions } from './blockTypeActions'

export type SelectionClipboardStatus = {
  tone: 'success' | 'error'
  message: string
}

type BlockSelectionToolbarProps = {
  anchorRef: RefObject<HTMLDivElement | null>
  clipboardStatus: SelectionClipboardStatus | null
  count: number
  disabled: boolean
  canMove: boolean
  moving: boolean
  moveLabel: string | null
  selectedBlocks: EditorBlock[]
  onCancelMove: () => void
  onClose: () => void
  onConfirmMove: () => void
  onConvert: (choice: BlockTypeChoice) => void
  hostItems?: HostItem[]
  onCopy: () => void
  onCut: () => void
  onDelete: () => void
  onDuplicate: () => void
  onFormat: (tag: BulkInlineFormat) => void
  onMove: () => void
  onParagraph: () => void
}

const formats = [
  { tag: 'strong', label: text.bulkLabels.strong, icon: Bold },
  { tag: 'em', label: text.bulkLabels.em, icon: Italic },
  { tag: 'u', label: text.bulkLabels.u, icon: Underline },
  { tag: 'del', label: text.bulkLabels.del_, icon: Strikethrough },
  { tag: 'code', label: text.bulkLabels.code, icon: Code2 },
] satisfies Array<{
  tag: BulkInlineFormat
  label: string
  icon: typeof Bold
}>

const editorReference = (editor: HTMLDivElement) => ({
  contextElement: editor,
  getBoundingClientRect: () => {
    const rect = editor.getBoundingClientRect()
    const viewport = window.innerHeight
    const top = Math.min(
      Math.max(rect.top, 8),
      Math.max(8, viewport - 8),
    )
    return {
      x: rect.left,
      y: top,
      left: rect.left,
      top,
      width: 1,
      height: 1,
      right: rect.left + 1,
      bottom: top + 1,
      toJSON: () => ({}),
    }
  },
})

const getReasonLabel = (
  support: ReturnType<typeof canConvertSelectedBlocks>,
) => {
  if (support.allowed) return null
  return text.conversionReasons[support.reason]
}

export const BlockSelectionToolbar = ({
  anchorRef,
  canMove,
  clipboardStatus,
  count,
  disabled,
  moving,
  moveLabel,
  selectedBlocks,
  onCancelMove,
  onClose,
  onConfirmMove,
  onConvert,
  hostItems,
  onCopy,
  onCut,
  onDelete,
  onDuplicate,
  onFormat,
  onMove,
  onParagraph,
}: BlockSelectionToolbarProps) => {
  const selectedIds = selectedBlocks.map((block) => block.id)
  const paragraphSupport = canConvertSelectedBlocks(
    selectedBlocks,
    selectedIds,
    { type: 'paragraph' },
  )
  const conversionOptions = blockTypeActions
    .map((action) => ({
      action,
      support: canConvertSelectedBlocks(selectedBlocks, selectedIds, action),
    }))
    .filter((item) => item.support.allowed)
  const firstDenied = blockTypeActions
    .map((action) => canConvertSelectedBlocks(selectedBlocks, selectedIds, action))
    .find((support) => !support.allowed)
  const convertReason =
    conversionOptions.length > 0
      ? null
      : (getReasonLabel(paragraphSupport) ??
        (firstDenied ? getReasonLabel(firstDenied) : null) ??
        text.selection.convertUnavailable)
  const paragraphReason = getReasonLabel(paragraphSupport)

  const [convertOpen, setConvertOpen] = useState(false)
  const rootRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-left',
  })
  const convertMenuMotionRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'top-left',
    active: convertOpen,
  })
  const convertButtonRef = useRef<HTMLButtonElement | null>(null)
  const convertMenuRef = useRef<HTMLDivElement | null>(null)
  const confirmMoveRef = useRef<HTMLButtonElement | null>(null)
  const moveButtonRef = useRef<HTMLButtonElement | null>(null)
  const previousMovingRef = useRef(moving)

  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: [offset(8), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  })
  const convertFloating = useFloating({
    open: convertOpen,
    placement: 'bottom-start',
    strategy: 'fixed',
    transform: false,
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  })

  useEffect(() => {
    const editor = anchorRef.current
    if (!editor) return
    refs.setReference(editorReference(editor))
    return () => refs.setReference(null)
  }, [anchorRef, refs])

  useEffect(() => {
    if (selectedIds.join('|') === '') {
      setConvertOpen(false)
    }
  }, [selectedIds])

  useEffect(() => {
    if (moving) {
      confirmMoveRef.current?.focus()
    } else if (previousMovingRef.current) {
      moveButtonRef.current?.focus()
    }
    previousMovingRef.current = moving
  }, [moving])

  useEffect(() => {
    if (!convertOpen) return
    const first = convertMenuRef.current?.querySelector<HTMLButtonElement>(
      'button[role="menuitem"]:not(:disabled)',
    )
    first?.focus()
    const closeOutside = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (
        target.closest(
          '.block-editor__selection-convert-menu, .block-editor__selection-convert-button',
        )
      ) {
        return
      }
      setConvertOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside, true)
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true)
    }
  }, [convertOpen])

  const closeConvert = (restoreFocus: boolean) => {
    setConvertOpen(false)
    convertFloating.refs.setReference(null)
    if (restoreFocus) convertButtonRef.current?.focus()
  }

  const openConvert = () => {
    const button = convertButtonRef.current
    if (!button) return
    convertFloating.refs.setReference(button)
    setConvertOpen(true)
  }

  const handleConvertKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault()
      event.stopPropagation()
      closeConvert(true)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      event.stopPropagation()
      const items = Array.from(
        convertMenuRef.current?.querySelectorAll<HTMLButtonElement>(
          'button[role="menuitem"]:not(:disabled)',
        ) ?? [],
      )
      if (!items.length) return
      const currentIndex = items.indexOf(
        document.activeElement as HTMLButtonElement,
      )
      const direction = event.key === 'ArrowDown' ? 1 : -1
      const nextIndex =
        currentIndex < 0
          ? direction > 0
            ? 0
            : items.length - 1
          : (currentIndex + direction + items.length) % items.length
      items[nextIndex]?.focus()
    }
  }

  const runConvert = (choice: BlockTypeChoice) => {
    closeConvert(true)
    onConvert(choice)
  }

  return (
    <>
      <div
        ref={(element) => {
          rootRef.current = element
          refs.setFloating(element)
        }}
        aria-label={text.selection.label}
        className={`block-editor__toolbar block-editor__selection-toolbar${moving ? ' block-editor__selection-toolbar--moving' : ''}`}
        role="toolbar"
        style={floatingStyles}
      >
        <span
          aria-label={text.selection.countLabel(count)}
          aria-live="polite"
          className="block-editor__selection-count"
        >
          {text.selection.count(count)}
        </span>
        {moving ? (
          <>
            <span className="block-editor__selection-move-status" aria-live="polite">
              {moveLabel
                ? `${text.selection.moveMode} · ${text.selection.moveTarget(moveLabel)}`
                : text.selection.moveMode}
            </span>
            <button
              ref={confirmMoveRef}
              aria-label={text.selection.confirmMove}
              className="block-editor__selection-action-label block-editor__selection-move-confirm"
              disabled={disabled}
              title={text.selection.confirmMove}
              type="button"
              onClick={onConfirmMove}
            >
              <Check aria-hidden="true" />
              <span>{text.selection.confirmMove}</span>
            </button>
            <button
              aria-label={text.selection.cancelMove}
              className="block-editor__selection-action-label"
              disabled={disabled}
              title={text.selection.cancelMove}
              type="button"
              onClick={onCancelMove}
            >
              <X aria-hidden="true" />
              <span>{text.selection.cancelMove}</span>
            </button>
          </>
        ) : (
          <>
            {hostItems?.length ? <HostButtons menu="selection" items={hostItems} /> : null}
            <button
              aria-label={text.selection.copy}
              disabled={disabled}
              title={text.selection.copy}
              type="button"
              onClick={onCopy}
            >
              <Copy aria-hidden="true" />
            </button>
            <button
              aria-label={text.selection.cut}
              disabled={disabled}
              title={text.selection.cut}
              type="button"
              onClick={onCut}
            >
              <Scissors aria-hidden="true" />
            </button>
            <button
              aria-label={text.selection.duplicate}
              disabled={disabled}
              title={text.selection.duplicate}
              type="button"
              onClick={onDuplicate}
            >
              <CopyPlus aria-hidden="true" />
            </button>
            <button
              ref={moveButtonRef}
              aria-label={text.selection.move}
              disabled={disabled || !canMove}
              title={text.selection.move}
              type="button"
              onClick={onMove}
            >
              <Move aria-hidden="true" />
            </button>
            <button
              ref={convertButtonRef}
              aria-expanded={convertOpen}
              aria-label={
                convertReason
                  ? `${text.selection.convert}（${convertReason}）`
                  : text.selection.convert
              }
              className="block-editor__selection-convert-button"
              disabled={disabled || conversionOptions.length === 0}
              title={convertReason ?? text.selection.convert}
              type="button"
              onClick={() => {
                if (convertOpen) closeConvert(true)
                else openConvert()
              }}
            >
              <Repeat aria-hidden="true" />
            </button>
            <button
              aria-label={
                paragraphReason
                  ? `${text.selection.paragraph}（${paragraphReason}）`
                  : text.selection.paragraph
              }
              disabled={disabled || !paragraphSupport.allowed}
              title={paragraphReason ?? text.selection.paragraph}
              type="button"
              onClick={onParagraph}
            >
              <Pilcrow aria-hidden="true" />
            </button>
            {formats.map(({ tag, label, icon: Icon }) => (
              <button
                key={tag}
                aria-label={label}
                disabled={disabled}
                title={label}
                type="button"
                onClick={() => onFormat(tag)}
              >
                <Icon aria-hidden="true" />
              </button>
            ))}
            <button
              aria-label={text.selection.delete}
              className="block-editor__toolbar-danger"
              disabled={disabled}
              title={text.selection.delete}
              type="button"
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" />
            </button>
            <button
              aria-label={text.selection.close}
              disabled={disabled}
              title={text.selection.close}
              type="button"
              onClick={onClose}
            >
              <X aria-hidden="true" />
            </button>
            {clipboardStatus ? (
              <span
                className={`block-editor__selection-status block-editor__selection-status--${clipboardStatus.tone}`}
                role={clipboardStatus.tone === 'error' ? 'alert' : 'status'}
              >
                {clipboardStatus.message}
              </span>
            ) : null}
          </>
        )}
      </div>
      {convertOpen ? (
        <div
          ref={(element) => {
            convertMenuRef.current = element
            convertMenuMotionRef.current = element
            convertFloating.refs.setFloating(element)
          }}
          aria-label={text.selection.convertMenu}
          className="block-editor__block-menu block-editor__selection-convert-menu"
          role="menu"
          style={convertFloating.floatingStyles}
          onKeyDown={handleConvertKeyDown}
        >
          {conversionOptions.map(({ action }) => {
            const Icon = action.icon
            return (
              <button
                key={`${action.type}-${action.level ?? ''}`}
                aria-label={action.label}
                className="block-editor__menu-item"
                disabled={disabled}
                role="menuitem"
                type="button"
                onClick={() =>
                  runConvert({
                    type: action.type,
                    level: action.level,
                  })
                }
              >
                <Icon aria-hidden="true" />
                <span className="block-editor__menu-label">
                  {action.label}
                </span>
              </button>
            )
          })}
        </div>
      ) : null}
    </>
  )
}
