import type { HostItem } from '../actions/hostActions'
import { HostButtons } from '../actions/HostButtons'
import { ActiveMatch } from '../search/ActiveMatch'
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react'
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import EditorModule from 'react-simple-code-editor'

import { isComposingKeyboardEvent } from '@/composition'
import {
  ensureCodeLanguage,
  getCodeLanguageLoadedRevision,
  highlightCodeForRevision,
  subscribeCodeLanguage,
} from '@/html/syntaxHighlight'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import type { EditorKeymap } from '@/editor/keymap/resolve'
import { writeTextToClipboard } from '../interactions/textClipboard'
import { text } from '../text'
import type { CodeLanguageMenuOption } from '../types'
import { useCodeLanguageMenuDecoration } from '../codeLanguageMenu'
import { buildCodeLanguageMenuOptions } from './codeLanguageOptions'
import { CodeLanguageMenu } from './CodeLanguageMenu'

import type { CodeBlock as CodeBlockType } from '@/model/types'

type CodeBlockProps = {
  hostItems?: HostItem[]
  block: CodeBlockType
  disabled: boolean
  readOnly: boolean
  readingMode?: boolean
  keymap: EditorKeymap
  onChange: (block: CodeBlockType) => void
}

const CODE_PREVIEW_HEIGHT = 176
const COPY_FEEDBACK_MS = 1600

const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(' ')
type CopyStatus = 'idle' | 'copied'
type CodeEditorHistoryRecord = {
  value: string
  selectionStart: number
  selectionEnd: number
  timestamp: number
}
type CodeEditorSession = {
  history: {
    stack: CodeEditorHistoryRecord[]
    offset: number
  }
}
const Editor =
  (EditorModule as unknown as { default?: typeof EditorModule }).default ??
  EditorModule

const setTextareaValue = (
  textarea: HTMLTextAreaElement,
  value: string,
  selectionStart: number,
  selectionEnd: number,
  inputType: string,
  data: string,
) => {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value',
  )?.set
  if (setter) setter.call(textarea, value)
  else textarea.value = value
  textarea.setSelectionRange(selectionStart, selectionEnd)
  const inputEvent =
    typeof InputEvent === 'function'
      ? new InputEvent('input', {
          bubbles: true,
          inputType,
          data,
        })
      : new Event('input', { bubbles: true })
  textarea.dispatchEvent(inputEvent)
}

const insertCodeLineBreak = (textarea: HTMLTextAreaElement) => {
  const value = textarea.value
  const start = textarea.selectionStart ?? value.length
  const end = textarea.selectionEnd ?? start
  let insertion = '\n'
  if (start === end) {
    const lineStart = value.lastIndexOf('\n', start - 1) + 1
    const indent = /^\s+/.exec(value.slice(lineStart, start))?.[0]
    if (indent) insertion = `\n${indent}`
  }
  const nextValue = value.slice(0, start) + insertion + value.slice(end)
  const nextPosition = start + insertion.length
  setTextareaValue(
    textarea,
    nextValue,
    nextPosition,
    nextPosition,
    'insertLineBreak',
    insertion,
  )
}

const getServerCodeLanguageRevision = () => 0

const useCodeLanguageRevision = (language?: string) => {
  const subscribe = useCallback(
    (listener: () => void) => subscribeCodeLanguage(listener),
    [],
  )
  const getSnapshot = useCallback(
    () => getCodeLanguageLoadedRevision(language),
    [language],
  )
  const revision = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerCodeLanguageRevision,
  )

  useEffect(() => {
    if (!language) return
    void ensureCodeLanguage(language)
  }, [language])

  return revision
}

const CodeBlockComponent = ({
  hostItems,
  block,
  disabled,
  readOnly,
  readingMode = false,
  keymap,
  onChange,
}: CodeBlockProps) => {
  const textareaId = useId()
  const languageMenuId = useId()
  const [open, setExpanded] = useState(false)
  const expanded = useContext(ActiveMatch)?.id === block.id || open
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle')
  const copyTimerRef = useRef<number | null>(null)
  const focusRestoreTimerRef = useRef<number | null>(null)
  const languageTriggerRef = useRef<HTMLButtonElement | null>(null)
  const languageFieldRef = useRef<HTMLDivElement | null>(null)
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false)
  const [activeLanguageIndex, setActiveLanguageIndex] = useState(0)
  const [compositionDraft, setCompositionDraft] = useState<string | null>(null)
  const pendingCompositionRef = useRef<string | null>(null)
  const editorRef = useRef<{ session: CodeEditorSession } | null>(null)
  const loadedRevision = useCodeLanguageRevision(block.language)
  const locked = readOnly || disabled
  const decoration = useCodeLanguageMenuDecoration()
  const { options: languageOptions, selectedIndex } = useMemo(
    () => buildCodeLanguageMenuOptions(block.language),
    [block.language],
  )
  const languageLabel =
    languageOptions[selectedIndex]?.label ?? text.code.plainLanguage
  const composition = useCompositionTracking(block.code, locked)
  const lineCount = block.code.split('\n').length
  const expandable = lineCount > 7 || block.code.length > 280
  const highlightCacheRef = useRef<{ key: string; html: string } | null>(null)
  const highlight = useCallback(
    (code: string) => {
      const key = `${loadedRevision}\u0000${block.language ?? ''}\u0000${code}`
      if (highlightCacheRef.current?.key === key) {
        return highlightCacheRef.current.html
      }
      const html = highlightCodeForRevision(
        code,
        block.language,
        loadedRevision,
      )
      highlightCacheRef.current = { key, html }
      return html
    },
    [block.language, loadedRevision],
  )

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
      if (focusRestoreTimerRef.current !== null) {
        window.clearTimeout(focusRestoreTimerRef.current)
      }
    },
    [],
  )

  useEffect(() => {
    if (!languageMenuOpen) return
    if (!locked && !readingMode) return
    setLanguageMenuOpen(false)
  }, [languageMenuOpen, locked, readingMode])

  useEffect(() => {
    if (!languageMenuOpen) return
    if (activeLanguageIndex < languageOptions.length) return
    setActiveLanguageIndex(Math.max(0, languageOptions.length - 1))
  }, [activeLanguageIndex, languageMenuOpen, languageOptions.length])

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

  const applyCodeValue = (code: string) => {
    if (locked) return
    if (composition.isComposing()) {
      pendingCompositionRef.current = code
      setCompositionDraft(code)
      return
    }
    if (!composition.shouldCommit(code)) return
    onChange({ ...block, code })
  }

  const closeLanguageMenu = useCallback(
    (options?: { restoreFocus?: boolean; afterDefault?: boolean }) => {
      setLanguageMenuOpen(false)
      if (!options?.restoreFocus) return
      const trigger = languageTriggerRef.current
      if (trigger && !trigger.disabled) {
        trigger.focus({ preventScroll: true })
      }
      if (!options.afterDefault) return
      if (focusRestoreTimerRef.current !== null) {
        window.clearTimeout(focusRestoreTimerRef.current)
      }
      focusRestoreTimerRef.current = window.setTimeout(() => {
        focusRestoreTimerRef.current = null
        const nextTrigger = languageTriggerRef.current
        if (!nextTrigger || nextTrigger.disabled) return
        const active = document.activeElement
        if (!active || active === document.body) {
          nextTrigger.focus({ preventScroll: true })
        }
      }, 0)
    },
    [],
  )

  const handleSelectLanguage = useCallback(
    (option: CodeLanguageMenuOption) => {
      setLanguageMenuOpen(false)
      const trigger = languageTriggerRef.current
      if (trigger && !trigger.disabled) {
        trigger.focus({ preventScroll: true })
      }
      if (locked) return
      const selectedOption = languageOptions[selectedIndex]
      if (selectedOption?.value === option.value) return
      onChange({ ...block, language: option.value || undefined })
    },
    [block, languageOptions, locked, onChange, selectedIndex],
  )

  const handleLanguageTriggerKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    if (locked || event.defaultPrevented) return
    if (isComposingKeyboardEvent(event.nativeEvent)) return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    event.stopPropagation()
    if (languageMenuOpen) return
    setActiveLanguageIndex(selectedIndex)
    setLanguageMenuOpen(true)
  }

  const applyEditorHistory = (
    textarea: HTMLTextAreaElement,
    direction: 'undo' | 'redo',
  ) => {
    const history = editorRef.current?.session.history
    if (!history) return
    const offset =
      direction === 'undo' ? history.offset - 1 : history.offset + 1
    const record = history.stack[offset]
    if (!record) return
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )?.set
    if (setter) setter.call(textarea, record.value)
    else textarea.value = record.value
    textarea.setSelectionRange(record.selectionStart, record.selectionEnd)
    history.offset =
      direction === 'undo'
        ? Math.max(history.offset - 1, 0)
        : Math.min(history.offset + 1, history.stack.length - 1)
    applyCodeValue(record.value)
  }

  return (
    <>
      <div className="block-editor__code">
        <div className="block-editor__code-header">
          {readingMode ? (
            <span className="block-editor__code-language block-editor__code-language--text">
              {languageLabel}
            </span>
          ) : (
            <div
              ref={languageFieldRef}
              className="block-editor__code-language-field"
            >
              <input
                aria-activedescendant={
                  languageMenuOpen && languageOptions[activeLanguageIndex]
                    ? `${languageMenuId}-option-${activeLanguageIndex}`
                    : undefined
                }
                aria-controls={languageMenuOpen ? languageMenuId : undefined}
                aria-expanded={languageMenuOpen}
                aria-haspopup="listbox"
                aria-label={text.code.languageLabel}
                autoComplete="off"
                className="block-editor__code-language"
                disabled={locked}
                placeholder={text.code.languagePlaceholder}
                role="combobox"
                spellCheck={false}
                value={block.language ?? ''}
                onChange={(event) => {
                  if (locked) return
                  onChange({
                    ...block,
                    language: event.target.value || undefined,
                  })
                }}
              />
              <button
                ref={languageTriggerRef}
                aria-controls={languageMenuOpen ? languageMenuId : undefined}
                aria-expanded={languageMenuOpen}
                aria-haspopup="listbox"
                aria-label={text.code.languageMenuButtonLabel}
                className={cx(
                  'block-editor__code-language--trigger',
                  decoration?.triggerClassName,
                )}
                disabled={locked}
                title={text.code.languageMenuButtonLabel}
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  if (locked) return
                  if (languageMenuOpen) {
                    closeLanguageMenu({ restoreFocus: true })
                    return
                  }
                  event.currentTarget.focus({ preventScroll: true })
                  setActiveLanguageIndex(selectedIndex)
                  setLanguageMenuOpen(true)
                }}
                onKeyDown={handleLanguageTriggerKeyDown}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <ChevronDown
                  aria-hidden="true"
                  className="block-editor__code-language-chevron"
                />
              </button>
            </div>
          )}
          {hostItems?.length ? <HostButtons menu="code" items={hostItems} /> : null}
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
            ref={editorRef}
            className="block-editor__code-input"
            disabled={locked}
            highlight={highlight}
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
              if (event.defaultPrevented) return
              if (isComposingKeyboardEvent(event.nativeEvent)) {
                event.stopPropagation()
              }
            }}
            onKeyDown={(event) => {
              if (locked) return
              if (event.defaultPrevented) return
              if (isComposingKeyboardEvent(event.nativeEvent)) return
              const textarea = event.currentTarget as HTMLTextAreaElement
              const explicitLineBreak = keymap.matchesExplicit(
                'block:line-break',
                event,
              )
              if (explicitLineBreak) {
                event.preventDefault()
                event.stopPropagation()
                insertCodeLineBreak(textarea)
                return
              }
              const explicitUndo = keymap.matchesExplicit('editor:undo', event)
              const explicitRedo = keymap.matchesExplicit('editor:redo', event)
              if (explicitUndo || explicitRedo) {
                event.stopPropagation()
                event.preventDefault()
                applyEditorHistory(textarea, explicitUndo ? 'undo' : 'redo')
                return
              }
              if (keymap.matches('block:line-break', event)) {
                event.preventDefault()
                event.stopPropagation()
                insertCodeLineBreak(textarea)
                return
              }
              if (keymap.matchesDefault('block:line-break', event)) {
                event.preventDefault()
                event.stopPropagation()
                return
              }
              const activeUndo = keymap.matches('editor:undo', event)
              const activeRedo = keymap.matches('editor:redo', event)
              if (activeUndo || activeRedo) {
                const command = activeUndo ? 'editor:undo' : 'editor:redo'
                const direction = activeUndo ? 'undo' : 'redo'
                const history = editorRef.current?.session.history
                const hasHistory = Boolean(
                  history &&
                  (direction === 'undo'
                    ? history.offset > 0
                    : history.offset < history.stack.length - 1),
                )
                if (
                  !hasHistory &&
                  direction === 'undo' &&
                  keymap.usesDefaultKeys(command)
                ) {
                  return
                }
                event.stopPropagation()
                event.preventDefault()
                applyEditorHistory(textarea, direction)
                return
              }
              const legacyUndo =
                !keymap.usesDefaultKeys('editor:undo') &&
                keymap.matchesDefault('editor:undo', event)
              const legacyRedo =
                !keymap.usesDefaultKeys('editor:redo') &&
                keymap.matchesDefault('editor:redo', event)
              if (legacyUndo || legacyRedo) {
                event.preventDefault()
                event.stopPropagation()
              }
            }}
            onValueChange={applyCodeValue}
            padding={16}
            preClassName="block-editor__code-highlight"
            tabSize={2}
            textareaClassName="block-editor__code-textarea"
            textareaId={textareaId}
            value={locked ? block.code : (compositionDraft ?? block.code)}
          />
        </div>
      </div>
      {languageMenuOpen && !readingMode && !locked ? (
        <CodeLanguageMenu
          activeIndex={activeLanguageIndex}
          anchorRef={languageFieldRef}
          decoration={decoration}
          keymap={keymap}
          menuId={languageMenuId}
          options={languageOptions}
          triggerRef={languageTriggerRef}
          onActiveIndexChange={setActiveLanguageIndex}
          onClose={closeLanguageMenu}
          onSelect={handleSelectLanguage}
        />
      ) : null}
    </>
  )
}

export const CodeBlock = memo(
  CodeBlockComponent,
  (previous, next) =>
    (!previous.hostItems?.length && !next.hostItems?.length) &&
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly &&
    previous.readingMode === next.readingMode &&
    previous.keymap === next.keymap,
)
