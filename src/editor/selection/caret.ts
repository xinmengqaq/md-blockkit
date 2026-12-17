type CaretDocument = Document & {
  caretPositionFromPoint?: (
    x: number,
    y: number,
  ) => { offsetNode: Node; offset: number } | null
  caretRangeFromPoint?: (x: number, y: number) => Range | null
}

export const getCaretRangeAtPoint = (x: number, y: number) => {
  const caretDocument = document as CaretDocument
  const range = caretDocument.caretRangeFromPoint?.(x, y)
  if (range) return range

  const position = caretDocument.caretPositionFromPoint?.(x, y)
  if (!position) return null
  const fallback = document.createRange()
  fallback.setStart(position.offsetNode, position.offset)
  fallback.collapse(true)
  return fallback
}
