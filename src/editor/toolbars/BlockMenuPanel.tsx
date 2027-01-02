import type { HostItem } from '../actions/hostActions'
import { HostButtons } from '../actions/HostButtons'
import {
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import {
  ClipboardPaste,
  Copy,
  ImageOff,
  ImageUp,
  Scissors,
  Trash2,
} from 'lucide-react'

import type { ActionDefinition } from '../actions/types'
import { text } from '../text'

type BlockMenuPanelProps = {
  frequentActions: ActionDefinition[]
  hasFrequentActions: boolean
  disableCutCopy: boolean
  disableDelete: boolean
  showImagePlaceholderActions: boolean
  floatingStyles: CSSProperties
  setMenuElement: (element: HTMLDivElement | null) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  onAction: (actionId: string) => void
  onCut: () => void
  hostItems?: HostItem[]
  onCopy: () => void
  onPaste: () => void
  onDelete: () => void
  onReplaceImage: () => void
  onRemoveImage: () => void
}

export const BlockMenuPanel = ({
  frequentActions,
  hasFrequentActions,
  disableCutCopy,
  disableDelete,
  showImagePlaceholderActions,
  floatingStyles,
  setMenuElement,
  onKeyDown,
  onAction,
  onCut,
  hostItems,
  onCopy,
  onPaste,
  onDelete,
  onReplaceImage,
  onRemoveImage,
}: BlockMenuPanelProps) => {
  return (
    <div
      ref={setMenuElement}
      aria-label={text.contextMenu.blockLabel}
      className={`block-editor__context-menu block-editor__context-menu--block${hasFrequentActions ? ' block-editor__context-menu--grid' : ''}`}
      role="menu"
      style={floatingStyles}
      onKeyDown={onKeyDown}
    >
      {hasFrequentActions ? (
        <>
          <div
            aria-label={text.contextMenu.frequent}
            className="block-editor__context-section"
            role="group"
          >
            <div className="block-editor__context-title">
              {text.contextMenu.frequent}
            </div>
            <div className="block-editor__context-grid">
              {frequentActions.map((action) => {
                const Icon = action.icon
                return (
                  <button
                    key={action.id}
                    aria-label={action.label}
                    className="block-editor__context-grid-item"
                    data-action-id={action.id}
                    role="menuitem"
                    title={action.label}
                    type="button"
                    onClick={() => onAction(action.id)}
                  >
                    <Icon aria-hidden="true" />
                    <span>{action.shortLabel}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="block-editor__menu-separator" role="separator" />
        </>
      ) : null}
      {hostItems?.length ? <HostButtons menu="context" items={hostItems} /> : null}
      <button
        aria-label={text.contextMenu.cut}
        className="block-editor__menu-item"
        disabled={disableCutCopy}
        role="menuitem"
        title={text.contextMenu.cut}
        type="button"
        onClick={onCut}
      >
        <Scissors aria-hidden="true" />
        <span className="block-editor__menu-label">
          {text.contextMenu.cut}
        </span>
      </button>
      <button
        aria-label={text.contextMenu.copy}
        className="block-editor__menu-item"
        disabled={disableCutCopy}
        role="menuitem"
        title={text.contextMenu.copy}
        type="button"
        onClick={onCopy}
      >
        <Copy aria-hidden="true" />
        <span className="block-editor__menu-label">
          {text.contextMenu.copy}
        </span>
      </button>
      <button
        aria-label={text.contextMenu.paste}
        className="block-editor__menu-item"
        role="menuitem"
        title={text.contextMenu.paste}
        type="button"
        onClick={onPaste}
      >
        <ClipboardPaste aria-hidden="true" />
        <span className="block-editor__menu-label">
          {text.contextMenu.paste}
        </span>
      </button>
      <button
        aria-label={text.contextMenu.delete}
        className="block-editor__menu-item block-editor__toolbar-danger"
        disabled={disableDelete}
        role="menuitem"
        title={text.contextMenu.delete}
        type="button"
        onClick={onDelete}
      >
        <Trash2 aria-hidden="true" />
        <span className="block-editor__menu-label">
          {text.contextMenu.delete}
        </span>
      </button>
      {showImagePlaceholderActions ? (
        <>
          <div className="block-editor__menu-separator" role="separator" />
          <button
            aria-label={text.contextMenu.replaceImage}
            className="block-editor__menu-item"
            role="menuitem"
            title={text.contextMenu.replaceImage}
            type="button"
            onClick={onReplaceImage}
          >
            <ImageUp aria-hidden="true" />
            <span className="block-editor__menu-label">
              {text.contextMenu.replaceImage}
            </span>
          </button>
          <button
            aria-label={text.contextMenu.removeImage}
            className="block-editor__menu-item"
            role="menuitem"
            title={text.contextMenu.removeImage}
            type="button"
            onClick={onRemoveImage}
          >
            <ImageOff aria-hidden="true" />
            <span className="block-editor__menu-label">
              {text.contextMenu.removeImage}
            </span>
          </button>
        </>
      ) : null}
    </div>
  )
}
