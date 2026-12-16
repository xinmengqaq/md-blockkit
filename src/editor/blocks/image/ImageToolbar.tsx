import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react-dom'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Crop,
  Eye,
  ImageUp,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { isComposingKeyboardEvent } from '@/composition'
import { useEnterMotion } from '@/motion'
import type { HistoryCommitOptions } from '@/model/history'
import type { ImageBlock, TextAlign } from '@/model/types'
import { text } from '@/text'

type ImageToolbarProps = {
  anchor: HTMLElement
  block: ImageBlock
  disabled: boolean
  isGif: boolean
  legacyImageFlow?: boolean
  preparingCrop: boolean
  onAltChange: (alt: string, options?: HistoryCommitOptions) => void
  onAltCancel: (initialAlt: string, historyKey: string) => void
  onBreakHistoryGroup: () => void
  onAlignChange: (align: TextAlign) => void
  onWidthChange: (width: number) => void
  onCrop: () => void
  onView: () => void
  onClose: (reason?: 'escape' | 'outside') => void
  onRemove: () => void
  onReplace: () => void
}

const WIDTH_PRESETS = [50, 75, 100]

type WidthInputProps = {
  currentWidth: number
  disabled: boolean
  onCommit: (width: number) => void
}

const WidthInput = ({
  currentWidth,
  disabled,
  onCommit,
}: WidthInputProps) => {
  const [draft, setDraft] = useState(String(currentWidth))
  const [invalid, setInvalid] = useState(false)
  const lastCommittedRef = useRef<number | null>(null)

  useEffect(() => {
    setDraft(String(currentWidth))
  }, [currentWidth])

  const commit = (fromBlur = false) => {
    const trimmed = draft.trim()
    if (!/^\d+$/.test(trimmed)) {
      setInvalid(true)
      setDraft(String(currentWidth))
      if (!fromBlur) return
      return
    }
    const next = Number(trimmed)
    if (next < 1 || next > 100) {
      setInvalid(true)
      setDraft(String(currentWidth))
      return
    }
    setInvalid(false)
    const baseline = lastCommittedRef.current ?? currentWidth
    if (next !== baseline && next !== currentWidth) {
      lastCommittedRef.current = next
      onCommit(next)
    }
    setDraft(String(next))
    if (fromBlur) lastCommittedRef.current = null
  }

  return (
    <label className="block-editor__image-width-input">
      <span className="block-editor__visually-hidden">
        {text.image.widthInputLabel}
      </span>
      <input
        aria-invalid={invalid || undefined}
        aria-label={text.image.widthInputLabel}
        disabled={disabled}
        inputMode="numeric"
        title={text.image.widthInputTitle}
        type="text"
        value={draft}
        onBlur={() => commit(true)}
        onChange={(event) => {
          setInvalid(false)
          setDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 3))
        }}
        onKeyDown={(event) => {
          if (isComposingKeyboardEvent(event.nativeEvent)) return
          if (event.key === 'Enter') {
            event.preventDefault()
            event.stopPropagation()
            commit()
            return
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            lastCommittedRef.current = null
            setInvalid(false)
            setDraft(String(currentWidth))
          }
        }}
      />
      <span>%</span>
    </label>
  )
}

export const ImageToolbar = ({
  anchor,
  block,
  disabled,
  isGif,
  legacyImageFlow = false,
  preparingCrop,
  onAltChange,
  onAltCancel,
  onBreakHistoryGroup,
  onAlignChange,
  onWidthChange,
  onCrop,
  onView,
  onClose,
  onRemove,
  onReplace,
}: ImageToolbarProps) => {
  const toolbarRef = useEnterMotion<HTMLDivElement>('popover', {
    origin: 'bottom',
  })
  const altInitialRef = useRef<string | null>(null)
  const { refs, floatingStyles } = useFloating({
    open: true,
    placement: 'top',
    strategy: 'fixed',
    transform: false,
    middleware: [offset(8), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  })
  const altHistoryKey = `image-alt:${block.id}`
  const currentWidth = block.width ?? 100
  const widthOptions = WIDTH_PRESETS.includes(currentWidth)
    ? WIDTH_PRESETS
    : [...WIDTH_PRESETS, currentWidth].sort((a, b) => a - b)

  useEffect(() => {
    refs.setReference(anchor)
    return () => refs.setReference(null)
  }, [anchor, refs])

  useEffect(() => {
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape' && !isComposingKeyboardEvent(event)) {
          onClose('escape')
        }
        return
      }
      const target = event.target as Node
      if (!anchor.contains(target) && !toolbarRef.current?.contains(target)) {
        onClose('outside')
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [anchor, onClose, toolbarRef])

  return (
    <div
      ref={(element) => {
        toolbarRef.current = element
        refs.setFloating(element)
      }}
      aria-label={text.image.toolbarLabel}
      className="block-editor__toolbar block-editor__image-toolbar"
      role="toolbar"
      style={floatingStyles}
    >
      <label>
        <span>{text.image.altLabel}</span>
        <input
          aria-label={text.image.altInputLabel}
          disabled={disabled}
          placeholder={text.image.altPlaceholder}
          value={block.alt ?? ''}
          onBlur={() => {
            altInitialRef.current = null
            onBreakHistoryGroup()
          }}
          onChange={(event) =>
            onAltChange(event.target.value, {
              historyKey: altHistoryKey,
              mergeWindowMs: Number.POSITIVE_INFINITY,
            })
          }
          onFocus={() => {
            altInitialRef.current = block.alt ?? ''
          }}
          onKeyDown={(event) => {
            if (isComposingKeyboardEvent(event.nativeEvent)) return
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            const initial = altInitialRef.current
            altInitialRef.current = null
            if (initial !== null && (block.alt ?? '') !== initial) {
              onAltCancel(initial, altHistoryKey)
            } else {
              onBreakHistoryGroup()
            }
            onClose('escape')
          }}
        />
      </label>
      <div className="block-editor__toolbar-group">
        {(
          [
            ['left', text.image.alignLeft, AlignLeft],
            ['center', text.image.alignCenter, AlignCenter],
            ['right', text.image.alignRight, AlignRight],
          ] as const
        ).map(([align, label, Icon]) => (
          <button
            key={align}
            aria-label={label}
            aria-pressed={block.align === align}
            disabled={disabled}
            title={label}
            type="button"
            onClick={() => onAlignChange(align)}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
        <label className="block-editor__image-width">
          <span>{text.image.widthLabel}</span>
          <select
            aria-label={text.image.widthLabel}
            disabled={disabled}
            value={currentWidth}
            onChange={(event) => onWidthChange(Number(event.target.value))}
          >
            {widthOptions.map((width) => (
              <option key={width} value={width}>
                {width}%
              </option>
            ))}
          </select>
        </label>
        <WidthInput
          currentWidth={currentWidth}
          disabled={disabled}
          onCommit={onWidthChange}
        />
        <button
          aria-label={text.image.view}
          disabled={disabled}
          title={text.image.view}
          type="button"
          onClick={onView}
        >
          <Eye aria-hidden="true" />
        </button>
        {legacyImageFlow && isGif ? null : (
          <button
            aria-label={
              legacyImageFlow
                ? text.image.recrop
                : isGif
                  ? `${text.image.crop}（${text.image.cropGifReason}）`
                  : text.image.crop
            }
            disabled={disabled || preparingCrop || isGif}
            title={
              isGif
                ? text.image.cropGifReason
                : preparingCrop
                  ? text.image.cropPreparing
                  : legacyImageFlow
                    ? text.image.recrop
                    : text.image.crop
            }
            type="button"
            onClick={onCrop}
          >
            <Crop aria-hidden="true" />
          </button>
        )}
        <button
          aria-label={text.image.replace}
          disabled={disabled}
          title={text.image.replace}
          type="button"
          onClick={onReplace}
        >
          <ImageUp aria-hidden="true" />
        </button>
        <button
          aria-label={text.image.remove}
          className="block-editor__toolbar-danger"
          disabled={disabled}
          title={text.image.remove}
          type="button"
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
