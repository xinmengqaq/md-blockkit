import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'

export type CaretDecorationShowRequest = {
  editor: HTMLElement
  editable: HTMLElement
  range: Range
  text: string
  className?: string
}

export type CaretDecorationController = {
  show: (request: CaretDecorationShowRequest) => 'shown' | 'no-space'
  clear: () => void
}

type CaretDecorationLayerProps = {
  onAutoHide: (reason: 'invalid' | 'no-space') => void
}

type CaretDecorationLayout = {
  left: number
  top: number
  lineHeight: number | null
}

type DecorationState = {
  text: string
  className?: string
  layout: CaretDecorationLayout
}

const parseInset = (value: string) => parseFloat(value) || 0

const contentRight = (element: HTMLElement, view: Window) => {
  const rect = element.getBoundingClientRect()
  const style = view.getComputedStyle(element)
  return (
    rect.right -
    parseInset(style.borderRightWidth) -
    parseInset(style.paddingRight)
  )
}

const contentLeft = (element: HTMLElement, view: Window) => {
  const rect = element.getBoundingClientRect()
  const style = view.getComputedStyle(element)
  return (
    rect.left +
    parseInset(style.borderLeftWidth) +
    parseInset(style.paddingLeft)
  )
}

const isScrollOrClipOverflow = (value: string) =>
  value === 'auto' ||
  value === 'scroll' ||
  value === 'hidden' ||
  value === 'clip'

const collectClipAncestors = (
  editable: HTMLElement,
  editor: HTMLElement,
  view: Window,
) => {
  const clips: HTMLElement[] = []
  let node: HTMLElement | null = editable
  while (node && node !== editor) {
    if (isScrollOrClipOverflow(view.getComputedStyle(node).overflowX)) {
      clips.push(node)
    }
    node = node.parentElement
  }
  if (isScrollOrClipOverflow(view.getComputedStyle(editor).overflowX)) {
    clips.push(editor)
  }
  return clips
}

const measureTextWidth = (
  editor: HTMLElement,
  text: string,
  className: string | undefined,
) => {
  const probe = editor.ownerDocument.createElement('span')
  probe.className = className
    ? `block-editor__caret-decoration ${className}`
    : 'block-editor__caret-decoration'
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText =
    'left:-9999px;pointer-events:none;position:absolute;top:0;visibility:hidden;white-space:nowrap;'
  probe.textContent = text
  editor.appendChild(probe)
  try {
    return probe.getBoundingClientRect().width
  } finally {
    probe.remove()
  }
}

type CaretRect = {
  right: number
  top: number
  height: number
}

const hasRectGeometry = (rect: DOMRect) =>
  rect.width !== 0 ||
  rect.height !== 0 ||
  rect.left !== 0 ||
  rect.top !== 0 ||
  rect.right !== 0 ||
  rect.bottom !== 0

// jsdom 等环境没有 Range 几何方法，退回可编辑区内容左边界
const readCaretRect = (
  range: Range,
  editable: HTMLElement,
  view: Window,
): CaretRect => {
  const getRect =
    typeof range.getBoundingClientRect === 'function'
      ? range.getBoundingClientRect.bind(range)
      : null
  if (getRect) {
    const rect = getRect()
    if (rect && hasRectGeometry(rect)) {
      return { right: rect.right, top: rect.top, height: rect.height }
    }
  }
  const getRects =
    typeof range.getClientRects === 'function'
      ? range.getClientRects.bind(range)
      : null
  if (getRects) {
    const rects = getRects()
    const first = rects && rects.length > 0 ? rects[0] : null
    if (first && hasRectGeometry(first)) {
      return { right: first.right, top: first.top, height: first.height }
    }
  }
  const editableRect = editable.getBoundingClientRect()
  const style = view.getComputedStyle(editable)
  const left =
    editableRect.left +
    parseInset(style.borderLeftWidth) +
    parseInset(style.paddingLeft)
  const top =
    editableRect.top +
    parseInset(style.borderTopWidth) +
    parseInset(style.paddingTop)
  return { right: left, top, height: editableRect.height }
}

type ClipHorizontalBounds = {
  left: number
  right: number
}

const getLineBounds = (
  editable: HTMLElement,
  editor: HTMLElement,
  view: Window,
): { clips: ClipHorizontalBounds[]; right: number } => {
  const editableRight = contentRight(editable, view)
  const parent = editable.parentElement
  let right = parent
    ? Math.max(editableRight, contentRight(parent, view))
    : editableRight
  const clips: ClipHorizontalBounds[] = []
  for (const clip of collectClipAncestors(editable, editor, view)) {
    const left = contentLeft(clip, view)
    const clipRight = contentRight(clip, view)
    clips.push({ left, right: clipRight })
    right = Math.min(right, clipRight)
  }
  right = Math.min(right, contentRight(editor, view))
  return { clips, right }
}

const measureDecoration = (
  request: CaretDecorationShowRequest,
): CaretDecorationLayout | null => {
  const { editor, editable, range, text, className } = request
  const view = editor.ownerDocument.defaultView
  if (!view) return null
  const caretRect = readCaretRect(range, editable, view)
  const lineBounds = getLineBounds(editable, editor, view)
  if (
    lineBounds.clips.some(
      (clip) =>
        caretRect.right < clip.left || caretRect.right > clip.right,
    )
  ) {
    return null
  }
  const textWidth = measureTextWidth(editor, text, className)
  const available = lineBounds.right - caretRect.right
  if (textWidth > available) return null
  const editorRect = editor.getBoundingClientRect()
  const editorStyle = view.getComputedStyle(editor)
  return {
    left:
      caretRect.right -
      editorRect.left -
      parseInset(editorStyle.borderLeftWidth) +
      editor.scrollLeft,
    top:
      caretRect.top -
      editorRect.top -
      parseInset(editorStyle.borderTopWidth) +
      editor.scrollTop,
    lineHeight: caretRect.height > 0 ? caretRect.height : null,
  }
}

export const CaretDecorationLayer = forwardRef<
  CaretDecorationController,
  CaretDecorationLayerProps
>(function CaretDecorationLayer({ onAutoHide }, ref) {
  const [decoration, setDecoration] = useState<DecorationState | null>(null)
  const decorationElementRef = useRef<HTMLSpanElement>(null)
  const activeRequestRef = useRef<CaretDecorationShowRequest | null>(null)
  const onAutoHideRef = useRef(onAutoHide)
  onAutoHideRef.current = onAutoHide

  const remeasure = useCallback(() => {
    const request = activeRequestRef.current
    if (!request) return
    const layout = measureDecoration(request)
    if (!layout) {
      activeRequestRef.current = null
      setDecoration(null)
      onAutoHideRef.current('no-space')
      return
    }
    const element = decorationElementRef.current
    if (!element) return
    element.style.left = `${layout.left}px`
    element.style.top = `${layout.top}px`
    element.style.lineHeight =
      layout.lineHeight === null ? '' : `${layout.lineHeight}px`
  }, [])

  const show = useCallback(
    (request: CaretDecorationShowRequest): 'shown' | 'no-space' => {
      const layout = measureDecoration(request)
      if (!layout) {
        activeRequestRef.current = null
        setDecoration(null)
        return 'no-space'
      }
      activeRequestRef.current = request
      setDecoration({
        text: request.text,
        className: request.className,
        layout,
      })
      return 'shown'
    },
    [],
  )

  const clear = useCallback(() => {
    if (activeRequestRef.current === null) return
    activeRequestRef.current = null
    setDecoration(null)
  }, [])

  useImperativeHandle(ref, () => ({ show, clear }), [clear, show])

  useEffect(() => {
    if (!decoration) return
    const request = activeRequestRef.current
    if (!request) return
    const run = () => remeasure()
    const disposers: Array<() => void> = []
    const view = request.editor.ownerDocument.defaultView
    if (view) {
      view.addEventListener('resize', run)
      disposers.push(() => view.removeEventListener('resize', run))
    }
    request.editor.addEventListener('scroll', run, true)
    disposers.push(() =>
      request.editor.removeEventListener('scroll', run, true),
    )
    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(run)
    if (resizeObserver) {
      const targets = new Set<HTMLElement>([
        request.editor,
        request.editable,
      ])
      const parent = request.editable.parentElement
      if (parent) targets.add(parent)
      if (view) {
        for (const clip of collectClipAncestors(
          request.editable,
          request.editor,
          view,
        )) {
          targets.add(clip)
        }
      }
      for (const target of targets) resizeObserver.observe(target)
      disposers.push(() => resizeObserver.disconnect())
    }
    const fonts = request.editor.ownerDocument.fonts
    if (fonts) {
      const onFonts = () => run()
      fonts.addEventListener('loadingdone', onFonts)
      disposers.push(() => fonts.removeEventListener('loadingdone', onFonts))
      let active = true
      void fonts.ready.then(() => {
        if (active) run()
      })
      disposers.push(() => {
        active = false
      })
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
  }, [decoration, remeasure])

  if (!decoration) return null
  return (
    <span
      ref={decorationElementRef}
      aria-hidden="true"
      className={
        decoration.className
          ? `block-editor__caret-decoration ${decoration.className}`
          : 'block-editor__caret-decoration'
      }
      style={{
        left: decoration.layout.left,
        top: decoration.layout.top,
        lineHeight:
          decoration.layout.lineHeight === null
            ? undefined
            : `${decoration.layout.lineHeight}px`,
      }}
    >
      {decoration.text}
    </span>
  )
})
