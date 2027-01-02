import type { Match } from './matches'

// DOM 中只读 Range，不在 contenteditable 或语法高亮层中插入标记。
export const highlightMatches = (editor: HTMLElement, matches: Match[], active: Match, panel: HTMLElement) => {
  const layer = editor.ownerDocument.createElement('div')
  layer.className = 'block-editor__matches'
  layer.setAttribute('aria-hidden', 'true')
  editor.append(layer)
  const surface = editor.querySelector<HTMLElement>('.block-editor__document')!
  let frame = 0
  let revealed = false
  const draw = () => {
    const inputs = new Map<string, HTMLElement>()
    for (const input of surface.querySelectorAll<HTMLElement>('[data-editor-input], [data-details-summary-input], .block-editor__code-highlight')) {
      const parent = input.closest<HTMLElement>('[data-list-item-id], [data-table-cell-id], [data-details-inner-id], [data-block-id]')?.dataset
      const id = parent?.listItemId ?? parent?.tableCellId ?? parent?.detailsInnerId ?? parent?.blockId
      if (id) inputs.set(id, input)
    }
    const origin = layer.getBoundingClientRect()
    const marks = document.createDocumentFragment()
    let current: HTMLElement | undefined
    let previous: HTMLElement | undefined
    let walker: TreeWalker
    let node: Text | null = null
    let offset = 0
    const seek = (position: number) => {
      while (node && offset + node.length <= position) {
        offset += node.length
        node = walker.nextNode() as Text | null
      }
      return node
    }
    for (const match of matches) {
      const input = inputs.get(match.id)
      if (!input) continue
      if (input !== previous) {
        previous = input
        walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT)
        node = walker.nextNode() as Text | null
        offset = 0
      }
      const start = seek(match.start)
      if (!start) continue
      const range = document.createRange()
      range.setStart(start, match.start - offset)
      const end = seek(match.end - 1)
      if (!end) continue
      range.setEnd(end, match.end - offset)
      const viewport = input.closest<HTMLElement>('.block-editor__table-scroll, .block-editor__code-viewport')
      const clip = viewport?.getBoundingClientRect()
      if (active === match && !revealed && viewport && clip) {
        const rect = range.getBoundingClientRect()
        if (rect.left < clip.left || rect.right > clip.right) viewport.scrollLeft += rect.left - clip.left - 12
        if (rect.top < clip.top || rect.bottom > clip.bottom) viewport.scrollTop += rect.top - clip.top - 12
      }
      for (const rect of range.getClientRects()) {
        const left = Math.max(rect.left, clip?.left ?? rect.left)
        const top = Math.max(rect.top, clip?.top ?? rect.top)
        const width = Math.min(rect.right, clip?.right ?? rect.right) - left
        const height = Math.min(rect.bottom, clip?.bottom ?? rect.bottom) - top
        if (width <= 0 || height <= 0) continue
        const mark = document.createElement('span')
        if (match === active) {
          mark.dataset.current = 'true'
          current ??= mark
        }
        mark.style.cssText = `left:${left-origin.left}px;top:${top-origin.top}px;width:${width}px;height:${height}px`
        marks.append(mark)
      }
    }
    layer.replaceChildren(marks)
    if (current && !revealed && panel.contains(document.activeElement)) {
      revealed = true
      current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }
  const schedule = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(draw)
  }
  const mutations = new MutationObserver(schedule)
  mutations.observe(surface, { childList: true, subtree: true, characterData: true })
  const resize = new ResizeObserver(schedule)
  resize.observe(surface)
  surface.addEventListener('scroll', schedule, true)
  schedule()
  return () => {
    cancelAnimationFrame(frame)
    mutations.disconnect()
    resize.disconnect()
    surface.removeEventListener('scroll', schedule, true)
    layer.remove()
  }
}
