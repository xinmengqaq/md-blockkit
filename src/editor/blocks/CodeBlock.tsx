import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import EditorModule from 'react-simple-code-editor'

import { isComposingKeyboardEvent } from '@/composition'
import { highlightCode } from '@/html/syntaxHighlight'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { writeTextToClipboard } from '../interactions/textClipboard'
import { text } from '../text'

import type { CodeBlock as CodeBlockType } from '@/model/types'

type CodeBlockProps = {
  block: CodeBlockType
  disabled: boolean
  readOnly: boolean
  readingMode?: boolean
  onChange: (block: CodeBlockType) => void
}

const CODE_PREVIEW_HEIGHT = 176
const COPY_FEEDBACK_MS = 1600
type CopyStatus = 'idle' | 'copied'
const Editor =
  (EditorModule as unknown as { default?: typeof EditorModule }).default ??
  EditorModule

export const CodeBlock = ({
  block,
  disabled,
  readOnly,
  readingMode = false,
  onChange,
}: CodeBlockProps) => {
  const textareaId = useId()
  const [expanded, setExpanded] = useState(false)
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle')
  const copyTimerRef = useRef<number | null>(null)
  const [compositionDraft, setCompositionDraft] = useState<string | null>(null)
  const pendingCompositionRef = useRef<string | null>(null)
  const locked = readOnly || disabled
  const composition = useCompositionTracking(block.code, locked)
  const lineCount = block.code.split('\n').length
  const expandable = lineCount > 7 || block.code.length > 280

  useEffect(() => {
    if (!locked) return
    composition.endComposition()
    pendingCompositionRef.current = null
    setCompositionDraft(null)
  }, [composition, locked])

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    },
    [],
  )

  const showCopiedFeedback = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    setCopyStatus('copied')
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle')
      copyTimerRef.current = null
    }, COPY_FEEDBACK_MS)
  }

  const handleCopyCode = () => {
    void writeTextToClipboard({ text: block.code, html: '' }).then((ok) => {
      if (ok) showCopiedFeedback()
    })
  }

  return (
    <div className="block-editor__code">
      <div className="block-editor__code-header">
        {readingMode ? (
          <span className="block-editor__code-language block-editor__code-language--text">
            {block.language ?? ''}
          </span>
        ) : (
          <input
            aria-label={text.code.languageLabel}
            className="block-editor__code-language"
            disabled={locked}
            placeholder={text.code.languagePlaceholder}
            value={block.language ?? ''}
            onChange={(event) => {
              if (locked) return
              onChange({ ...block, language: event.target.value || undefined })
            }}
          />
        )}
        {readingMode ? (
          <button
            aria-label={text.code.copy}
            className="block-editor__code-copy"
            data-copy-status={copyStatus}
            title={text.code.copy}
            type="button"
            onClick={handleCopyCode}
          >
            {copyStatus === 'copied' ? (
              <Check aria-hidden="true" />
            ) : (
              <Copy aria-hidden="true" />
            )}
          </button>
        ) : null}
        {expandable ? (
          <button
            aria-expanded={expanded}
            aria-label={expanded ? text.code.collapse : text.code.expand}
            className="block-editor__code-expand"
            title={expanded ? text.code.collapse : text.code.expand}
            type="button"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? (
              <ChevronUp aria-hidden="true" />
            ) : (
              <ChevronDown aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
      <label className="block-editor__visually-hidden" htmlFor={textareaId}>
        {text.code.contentLabel}
      </label>
      <div
        className="block-editor__code-viewport"
        style={
          expandable && !expanded
            ? { maxHeight: `${CODE_PREVIEW_HEIGHT}px` }
            : undefined
        }
      >
        <Editor
          className="block-editor__code-input"
          disabled={locked}
          highlight={(code) => highlightCode(code, block.language)}
          insertSpaces
          onCompositionEnd={(event) => {
            const pending = pendingCompositionRef.current
            const target =
              event.target instanceof HTMLTextAreaElement
                ? event.target.value
                : block.code
            const nextCode = pending ?? target
            composition.endComposition()
            pendingCompositionRef.current = null
            setCompositionDraft(null)
            if (locked) return
            if (!composition.shouldCommit(nextCode)) return
            onChange({ ...block, code: nextCode })
          }}
          onCompositionStart={() => {
            if (locked) return
            composition.startComposition()
            pendingCompositionRef.current = null
            setCompositionDraft(block.code)
          }}
          onKeyDownCapture={(event) => {
            if (isComposingKeyboardEvent(event.nativeEvent)) {
              event.stopPropagation()
            }
          }}
          onKeyDown={(event) => {
            if (locked) return
            if (isComposingKeyboardEvent(event.nativeEvent)) return
            const key = event.key.toLowerCase()
            if (
              (event.ctrlKey || event.metaKey) &&
              !event.altKey &&
              (key === 'z' || key === 'y')
            ) {
              event.stopPropagation()
            }
          }}
          onValueChange={(code) => {
            if (locked) return
            if (composition.isComposing()) {
              pendingCompositionRef.current = code
              setCompositionDraft(code)
              return
            }
            if (!composition.shouldCommit(code)) return
            onChange({ ...block, code })
          }}
          padding={16}
          preClassName="block-editor__code-highlight"
          tabSize={2}
          textareaClassName="block-editor__code-textarea"
          textareaId={textareaId}
          value={locked ? block.code : (compositionDraft ?? block.code)}
        />
      </div>
    </div>
  )
}
