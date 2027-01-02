import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, X } from 'lucide-react'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { isComposingKeyboardEvent } from '@/composition'
import { text } from '@/text'
import type { BlockEditorModel } from '../useBlockEditorModel'
import type { EditorKeymap } from '../keymap/resolve'
import { useIsomorphicLayoutEffect } from '../useIsomorphicLayoutEffect'
import { findMatches, replaceMatches } from './matches'
import { highlightMatches } from './highlightMatches'

const labels = text.search

export const useSearch = (model: BlockEditorModel, keymap: EditorKeymap, enabled: boolean, readOnly: boolean) => {
  const [state, setState] = useState<{ query: string; expanded: boolean } | null>(null)
  const [sensitive, setSensitive] = useState(false)
  const [replacement, setReplacement] = useState('')
  const [index, setIndex] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const visible = enabled && !!state
  const expanded = visible && !readOnly && state.expanded
  const query = visible ? state.query : ''
  const matches = useMemo(() => findMatches(model.blocks, query, sensitive), [model.blocks, query, sensitive])
  const count = matches.length
  const position = index < count ? index : 0
  const active = matches[position]
  const { editorRef } = model

  useIsomorphicLayoutEffect(() => {
    if (!visible) return
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [visible])
  useIsomorphicLayoutEffect(() => {
    if (!enabled) setState(null)
  }, [enabled])
  useIsomorphicLayoutEffect(() => {
    if (active && editorRef.current && panel.current) {
      return highlightMatches(editorRef.current, matches, active, panel.current)
    }
    return undefined
  }, [active, matches, editorRef, expanded])

  const open = (replace = false, selected?: string) => {
    const target = document.activeElement
    const selection = window.getSelection()
    if (target instanceof HTMLElement && !panel.current?.contains(target)) origin.current = target
    const value = selected ?? (target instanceof HTMLTextAreaElement
      ? target.value.slice(target.selectionStart, target.selectionEnd)
      : selection?.rangeCount && editorRef.current?.contains(selection.getRangeAt(0).commonAncestorContainer)
        ? selection.toString() : '')
    model.closeSlashMenu()
    model.setShortcutDrawerOpen(false)
    model.closeInsertMenu(false)
    model.setToolbarBlockId(null)
    setState({ query: value.split(/[\r\n]/)[0] || query, expanded: replace })
    setIndex(0)
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }
  const close = () => {
    setState(null)
    setReplacement('')
    if (panel.current?.contains(document.activeElement) && origin.current?.isConnected) origin.current.focus({ preventScroll: true })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!enabled || event.defaultPrevented || isComposingKeyboardEvent(event.nativeEvent)) return
    const target = event.target as HTMLElement
    if (target.closest('.block-editor') !== editorRef.current) return
    if (!target.closest('.block-editor__document, .block-editor__search, .block-editor__utility-bar') && target !== editorRef.current) return
    const replace = !readOnly && keymap.matches('editor:replace', event)
    if (replace || keymap.matches('editor:find', event)) open(replace)
    else if (visible && keymap.matches('editor:close-overlay', event) && !model.slashMenu) close()
    else return
    event.preventDefault()
    event.stopPropagation()
  }
  const move = (delta: number) => {
    if (count) setIndex((position + count + delta) % count)
  }
  const replace = (all: boolean) => {
    if (!active || readOnly || model.blocks !== model.blocksRef.current) return
    const next = replaceMatches(model.blocks, all ? matches : [active], replacement)
    if (next.some((block, i) => block !== model.blocks[i])) model.commit(next)
    if (all) setIndex(0)
    else {
      const remaining = findMatches(next, query, sensitive)
      const after = active.start + replacement.length
      const nextIndex = remaining.findIndex((hit, i) => i >= position && (hit.id !== active.id || hit.start >= after))
      setIndex(Math.max(0, nextIndex))
    }
  }
  const Toggle = expanded ? ChevronDown : ChevronRight
  const content = visible ? (
    <div className="block-editor__search-anchor">
      <div ref={panel} role="search" aria-label={labels.find} className="block-editor__search"
        onPointerDown={event => event.stopPropagation()}
        onMouseDown={event => event.stopPropagation()}
        onKeyDown={event => {
          event.stopPropagation()
          if (event.key !== 'Enter' || isComposingKeyboardEvent(event.nativeEvent) || !(event.target instanceof HTMLInputElement)) return
          event.preventDefault()
          if (event.target === field.current) move(event.shiftKey ? -1 : 1)
          else replace(false)
        }}>
        <div>
          {!readOnly && <button type="button" title={labels.toggle} aria-label={labels.toggle} aria-expanded={expanded} onClick={() => setState({ query, expanded: !expanded })}><Toggle /></button>}
          <input ref={field} aria-label={labels.find} placeholder={labels.find} value={query} onChange={event => {
            setState({ query: event.target.value, expanded })
            setIndex(0)
          }} />
          <button type="button" title={labels.sensitive} aria-label={labels.sensitive} aria-pressed={sensitive} onClick={() => { setSensitive(!sensitive); setIndex(0) }}>Aa</button>
          <output>{query && (count ? `${position + 1}/${count}` : labels.empty)}</output>
          <button type="button" disabled={!count} title={labels.previous} aria-label={labels.previous} onClick={() => move(-1)}><ArrowUp /></button>
          <button type="button" disabled={!count} title={labels.next} aria-label={labels.next} onClick={() => move(1)}><ArrowDown /></button>
          <button type="button" title={labels.close} aria-label={labels.close} onClick={close}><X /></button>
        </div>
        {expanded && <div>
          <input aria-label={labels.with} placeholder={labels.with} value={replacement} onChange={event => setReplacement(event.target.value)} />
          <button type="button" disabled={!count} onClick={() => replace(false)}>{labels.replace}</button>
          <button type="button" disabled={!count} onClick={() => replace(true)}>{labels.all}</button>
        </div>}
      </div>
    </div>
  ) : null
  return { active, content, onKeyDown, open: enabled ? open : undefined }
}
