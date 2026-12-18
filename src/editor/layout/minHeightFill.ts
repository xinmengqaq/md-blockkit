const FALLBACK_EMPTY_BLOCK_HEIGHT = 34

const parseLength = (value: string) => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const measureEmptyParagraphHeight = (documentSurface: HTMLElement) => {
  const ownerDocument = documentSurface.ownerDocument
  const probe = ownerDocument.createElement('div')
  probe.className = 'block-editor__block'
  probe.setAttribute('aria-hidden', 'true')
  probe.style.left = '-9999px'
  probe.style.pointerEvents = 'none'
  probe.style.position = 'absolute'
  probe.style.top = '0'
  probe.style.visibility = 'hidden'

  const content = ownerDocument.createElement('div')
  content.className = 'block-editor__block-content'
  const paragraph = ownerDocument.createElement('p')
  paragraph.className = 'block-editor__paragraph block-editor__editable'
  content.appendChild(paragraph)
  probe.appendChild(content)

  documentSurface.appendChild(probe)
  const height = probe.getBoundingClientRect().height
  probe.remove()
  return height > 0 ? height : FALLBACK_EMPTY_BLOCK_HEIGHT
}

export const countMinHeightFillParagraphs = (
  editor: HTMLElement,
  minHeight: number,
) => {
  if (!Number.isFinite(minHeight) || minHeight <= 0) return 0
  const documentSurface = editor.querySelector<HTMLElement>(
    '.block-editor__document',
  )
  if (!documentSurface) return 0
  if (documentSurface.getBoundingClientRect().height <= 0) return null

  const view = documentSurface.ownerDocument.defaultView
  if (!view) return 0
  const style = view.getComputedStyle(documentSurface)
  const paddingTop = parseLength(style.paddingTop)
  const paddingBottom = parseLength(style.paddingBottom)
  const borderTop = parseLength(style.borderTopWidth)
  const borderBottom = parseLength(style.borderBottomWidth)
  const targetContentHeight =
    style.boxSizing === 'border-box'
      ? minHeight - paddingTop - paddingBottom - borderTop - borderBottom
      : minHeight
  if (targetContentHeight <= 0) return 0

  const contentHeight = Array.from(documentSurface.children).reduce(
    (total, child) =>
      child.classList.contains('block-editor__block')
        ? total + child.getBoundingClientRect().height
        : total,
    0,
  )
  const blankHeight = targetContentHeight - contentHeight
  if (blankHeight <= 0) return 0

  const rowHeight = measureEmptyParagraphHeight(documentSurface)
  if (rowHeight <= 0) return null
  return Math.floor(blankHeight / rowHeight)
}
