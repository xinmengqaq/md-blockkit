import {
  useCallback,
  useMemo,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import type { EditorShortcut, EditorShortcutContext } from '@/editor/api/types'
import {
  createEditorKeymap,
  findShortcutMatch,
  resolveShortcuts,
} from './resolve'

type UseEditorShortcutsOptions = {
  shortcuts?: readonly EditorShortcut[]
  enableSearch?: boolean
  readOnly: boolean
  disabled: boolean
}

export const useEditorShortcuts = ({
  shortcuts,
  enableSearch,
  readOnly,
  disabled,
}: UseEditorShortcutsOptions) => {
  const resolved = useMemo(
    () => resolveShortcuts(shortcuts, enableSearch, readOnly),
    [shortcuts, enableSearch, readOnly],
  )
  const resolvedRef = useRef(resolved)
  resolvedRef.current = resolved
  const stateRef = useRef({ readOnly, disabled })
  stateRef.current = { readOnly, disabled }
  const keymap = useMemo(
    () => createEditorKeymap(() => resolvedRef.current),
    [],
  )
  const getCatalog = useCallback(() => resolvedRef.current.catalog, [])
  const onKeyDownCapture = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (stateRef.current.disabled || stateRef.current.readOnly) return
      if (event.defaultPrevented) return
      if (isComposingKeyboardEvent(event.nativeEvent)) return
      const context: EditorShortcutContext = {
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        repeat: event.repeat,
      }
      const current = resolvedRef.current
      for (const command of current.hostCommands) {
        if (findShortcutMatch(current, command.id, context) === null) {
          continue
        }
        if (command.run(context) === true) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
      }
    },
    [],
  )
  return {
    catalog: resolved.catalog,
    keymap,
    getCatalog,
    onKeyDownCapture,
  }
}
