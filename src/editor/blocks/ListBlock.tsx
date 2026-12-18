import { memo, type KeyboardEvent, type MutableRefObject, useRef } from 'react'

import {
  changeListItemIndent,
  insertListItemAfter,
  splitListItem,
} from '@/model/commands'
import { isTypingInputType, type HistoryCommitOptions } from '@/model/history'
import type { ListBlock as ListBlockType } from '@/model/types'
import { useCompositionTracking } from '@/editor/selection/useCompositionTracking'
import { useSyncedEditableHtml } from '@/editor/selection/editableHtml'
import { splitEditorAtCaret } from '@/editor/selection/selectionRange'

const getListKeyboardAction = (
  key: string,
  options: { shiftKey: boolean; isEmpty: boolean },
) => {
  if (key === 'Tab') {
    return options.shiftKey ? 'decrease-indent' : 'increase-indent'
  }
  if (key === 'Enter' && !options.shiftKey) {
    return options.isEmpty ? 'exit-list' : 'insert-item'
  }
  if (key === 'Backspace' && options.isEmpty) return 'exit-list'
  return null
}

type ListBlockProps = {
  block: ListBlockType
  disabled: boolean
  readOnly: boolean
  onChange: (block: ListBlockType, options?: HistoryCommitOptions) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  onExitItem: (itemId: string) => void
}

type ListItemEditableProps = {
  itemId: string
  html: string
  disabled: boolean
  readOnly: boolean
  historyKey: string
  composingItemRef: MutableRefObject<string | null>
  onCommit: (
    itemId: string,
    editable: HTMLElement,
    options?: HistoryCommitOptions,
  ) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

const ListItemEditable = ({
  itemId,
  html,
  disabled,
  readOnly,
  historyKey,
  composingItemRef,
  onCommit,
  onKeyDown,
}: ListItemEditableProps) => {
  const locked = readOnly || disabled
  const composition = useCompositionTracking(html, locked)
  const { ref, dangerouslySetInnerHTML } =
    useSyncedEditableHtml<HTMLSpanElement>(html)

  return (
    <span
      ref={ref}
      className="block-editor__editable"
      contentEditable={!locked}
      data-editor-input
      onInput={(event) => {
        if (
          locked ||
          composition.isComposing() ||
          event.nativeEvent.isComposing
        ) {
          return
        }
        if (composingItemRef.current !== itemId) {
          const inputType = event.nativeEvent.inputType
          if (!composition.shouldCommit(event.currentTarget.innerHTML)) return
          onCommit(
            itemId,
            event.currentTarget,
            isTypingInputType(inputType) ? { historyKey } : undefined,
          )
        }
      }}
      onCompositionStart={() => {
        composition.startComposition()
        composingItemRef.current = itemId
      }}
      onCompositionEnd={(event) => {
        composition.endComposition()
        composingItemRef.current = null
        if (locked) return
        if (!composition.shouldCommit(event.currentTarget.innerHTML)) return
        onCommit(itemId, event.currentTarget, { historyKey })
      }}
      onKeyDown={onKeyDown}
      suppressContentEditableWarning
      dangerouslySetInnerHTML={dangerouslySetInnerHTML}
    />
  )
}

const ListBlockComponent = ({
  block,
  disabled,
  readOnly,
  onChange,
  onKeyDown,
  onExitItem,
}: ListBlockProps) => {
  const Tag = block.type === 'ordered-list' ? 'ol' : 'ul'
  const listRef = useRef<HTMLOListElement & HTMLUListElement>(null)
  const composingItemRef = useRef<string | null>(null)
  const locked = readOnly || disabled
  const commitItem = (
    itemId: string,
    editable: HTMLElement,
    options?: HistoryCommitOptions,
  ) => {
    if (locked) return
    if (block.type === 'unordered-list' && block.items.length === 1 &&
      /^\[ \] $/.test(editable.textContent?.replaceAll('\u00a0', ' ') ?? '')) {
      onChange({ ...block, type: 'task-list', items: [{ ...block.items[0], html: '', checked: false }] })
      focusItem(itemId)
      return
    }
    onChange(
      {
        ...block,
        items: block.items.map((current) =>
          current.id === itemId
            ? { ...current, html: editable.innerHTML }
            : current,
        ),
      },
      options?.historyKey ? options : undefined,
    )
  }

  const focusItem = (itemId: string) => {
    requestAnimationFrame(() => {
      Array.from(
        listRef.current?.querySelectorAll<HTMLElement>('[data-list-item-id]') ??
          [],
      )
        .find((element) => element.dataset.listItemId === itemId)
        ?.querySelector<HTMLElement>('[data-editor-input]')
        ?.focus()
    })
  }

  return (
    <Tag
      ref={listRef}
      className={`block-editor__list block-editor__list--${block.type}`}
    >
      {block.items.map((item, index) => (
        <li
          key={item.id}
          data-list-item-id={item.id}
          style={{ marginLeft: `${item.indent * 24}px` }}
        >
          {block.type === 'task-list' ? (
            <input
              aria-label={`任务 ${index + 1}`}
              checked={Boolean(item.checked)}
              disabled={locked}
              onChange={(event) => {
                if (locked) return
                onChange({
                  ...block,
                  items: block.items.map((current) =>
                    current.id === item.id
                      ? { ...current, checked: event.target.checked }
                      : current,
                  ),
                })
              }}
              type="checkbox"
            />
          ) : null}
          <ListItemEditable
            composingItemRef={composingItemRef}
            disabled={disabled}
            historyKey={`${block.id}:item:${item.id}`}
            html={item.html}
            itemId={item.id}
            onCommit={commitItem}
            onKeyDown={(event) => {
              if (locked) return
              if (event.nativeEvent.isComposing) {
                onKeyDown(event)
                return
              }
              const action = getListKeyboardAction(event.key, {
                shiftKey: event.shiftKey,
                isEmpty: (event.currentTarget.textContent ?? '').trim() === '',
              })
              if (!action) {
                onKeyDown(event)
                return
              }
              event.preventDefault()
              if (
                action === 'increase-indent' ||
                action === 'decrease-indent'
              ) {
                onChange(
                  changeListItemIndent(
                    block,
                    item.id,
                    action === 'increase-indent' ? 'increase' : 'decrease',
                  ),
                )
                return
              }
              if (action === 'insert-item') {
                const split = splitEditorAtCaret(event.currentTarget)
                const next = split
                  ? splitListItem(
                      block,
                      item.id,
                      split.beforeHtml,
                      split.afterHtml,
                    )
                  : insertListItemAfter(block, item.id)
                onChange(next)
                focusItem(next.items[index + 1].id)
                return
              }
              onExitItem(item.id)
            }}
            readOnly={readOnly}
          />
        </li>
      ))}
    </Tag>
  )
}

export const ListBlock = memo(
  ListBlockComponent,
  (previous, next) =>
    previous.block === next.block &&
    previous.disabled === next.disabled &&
    previous.readOnly === next.readOnly,
)
