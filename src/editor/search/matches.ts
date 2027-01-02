import type { EditorBlock } from '@/model/types'

export type Match = {
  id: string
  ancestors: string[]
  start: number
  end: number
}

// 模型与页面共用块、列表项、单元格的 id。折叠或未加载的正文同样参与查找。
const mapFields = (
  blocks: EditorBlock[],
  visit: (id: string, value: string, parents: string[], code: boolean) => string,
  parents: string[] = [],
): EditorBlock[] => {
  const inline = <T extends { id: string; html: string }>(item: T) => {
    const html = visit(item.id, item.html, parents, false)
    return html === item.html ? item : { ...item, html }
  }
  return blocks.map((block) => {
    switch (block.type) {
      case 'extension':
      case 'divider':
      case 'image':
        return block
      case 'code': {
        const code = visit(block.id, block.code, parents, true)
        return code === block.code ? block : { ...block, code }
      }
      case 'details': {
        const summaryHtml = visit(block.id, block.summaryHtml, parents, false)
        const children = mapFields(block.blocks, visit, [...parents, block.id])
        return summaryHtml === block.summaryHtml && children.every((b, i) => b === block.blocks[i])
          ? block : { ...block, summaryHtml, blocks: children }
      }
      case 'table': {
        const rows = block.rows.map((row) => row.map(inline))
        return rows.every((row, i) => row.every((cell, j) => cell === block.rows[i][j]))
          ? block : { ...block, rows }
      }
      case 'task-list':
      case 'ordered-list':
      case 'unordered-list': {
        const items = block.items.map(inline)
        return items.every((item, i) => item === block.items[i]) ? block : { ...block, items }
      }
      default:
        return inline(block)
    }
  })
}

export const findMatches = (blocks: EditorBlock[], query: string, sensitive: boolean) => {
  const matches: Match[] = []
  if (!query) return matches
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), sensitive ? 'gu' : 'giu')
  const template = document.createElement('template')
  mapFields(blocks, (id, value, ancestors, code) => {
    // 每行独立匹配；Range 的文本偏移不计 br。
    let offset = 0
    for (const line of code ? [value] : value.split(/<br\s*\/?>/i)) {
      let content = line
      if (!code && /[<&]/.test(line)) {
        template.innerHTML = line
        content = template.content.textContent ?? ''
      }
      for (const { index, 0: word } of content.matchAll(pattern)) {
        const start = offset + index
        matches.push({ id, ancestors, start, end: start + word.length })
      }
      offset += content.length
    }
    return value
  })
  return matches
}

// 只改文本节点，不重解析 Markdown。按原格式片段分配替换文字，余量沿用末段格式。
export const replaceMatches = (blocks: EditorBlock[], matches: Match[], replacement: string) => {
  const grouped = new Map<string, Match[]>()
  for (const match of matches) {
    const list = grouped.get(match.id)
    if (list) list.push(match)
    else grouped.set(match.id, [match])
  }
  return mapFields(blocks, (id, value, _, code) => {
    const hits = grouped.get(id)
    if (!hits) return value
    const template = document.createElement('template')
    if (code) template.content.append(document.createTextNode(value))
    else template.innerHTML = value
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
    let offset = 0
    let index = 0
    let remaining = replacement
    const empty: Text[] = []
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const original = node.data
      const end = offset + original.length
      let result = ''
      let from = 0
      while (index < hits.length && hits[index].start < end) {
        const hit = hits[index]
        const start = Math.max(0, hit.start - offset)
        result += original.slice(from, start)
        if (hit.end > end) {
          const length = Array.from(original.slice(start)).length
          const chars = Array.from(remaining)
          result += chars.slice(0, length).join('')
          remaining = chars.slice(length).join('')
          from = original.length
          break
        }
        result += remaining
        remaining = replacement
        from = hit.end - offset
        index++
      }
      node.data = result + original.slice(from)
      if (!node.data) empty.push(node)
      offset = end
    }
    if (code) return template.content.textContent ?? ''
    for (const node of empty) {
      let parent = node.parentElement
      node.remove()
      while (parent && !parent.hasChildNodes()) {
        const next = parent.parentElement
        parent.remove()
        parent = next
      }
    }
    return template.innerHTML
  })
}
