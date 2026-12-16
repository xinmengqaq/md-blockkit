import type { Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'

import { text } from '@/text'

type MarkdownNode = {
  type: string
  value?: string
  identifier?: string
  children?: MarkdownNode[]
  position?: {
    start: { offset?: number }
    end: { offset?: number }
  }
}

export type MarkdownImportReport = {
  removedImages: string[]
  wikiLinks: string[]
  callouts: string[]
}

const createReport = (): MarkdownImportReport => ({
  removedImages: [],
  wikiLinks: [],
  callouts: [],
})

const addUnique = (list: string[], value: string) => {
  const trimmed = value.trim()
  if (trimmed && !list.includes(trimmed)) list.push(trimmed)
}

const nodeSource = (node: MarkdownNode, source: string) => {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  return start === undefined || end === undefined
    ? ''
    : source.slice(start, end)
}

const nodeFirstLine = (node: MarkdownNode, source: string) =>
  nodeSource(node, source).split('\n')[0]

type NormalizeContext = {
  source: string
  report?: MarkdownImportReport
}

const calloutLabels: Record<string, string> = {
  abstract: '摘要',
  attention: '注意',
  bug: '问题',
  caution: '注意',
  danger: '危险',
  error: '错误',
  example: '示例',
  failure: '失败',
  faq: '问答',
  help: '帮助',
  info: '信息',
  note: '备注',
  question: '问题',
  quote: '引用',
  success: '成功',
  summary: '摘要',
  tip: '提示',
  todo: '待办',
  warning: '警告',
}

const collectReferences = (
  node: MarkdownNode,
  imageReferences: Set<string>,
  linkReferences: Set<string>,
) => {
  if (node.type === 'imageReference' && node.identifier) {
    imageReferences.add(node.identifier.toLowerCase())
  }
  if (node.type === 'linkReference' && node.identifier) {
    linkReferences.add(node.identifier.toLowerCase())
  }
  node.children?.forEach((child) =>
    collectReferences(child, imageReferences, linkReferences),
  )
}

const normalizeObsidianText = (
  value: string,
  report?: MarkdownImportReport,
) =>
  value
    .replace(/!\[\[[^\]]+\]\]/g, (match) => {
      if (report) addUnique(report.removedImages, match)
      return ''
    })
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, target, alias) => {
      if (report) addUnique(report.wikiLinks, match)
      return String(alias ?? target).trim()
    })

const normalizeCallout = (
  node: MarkdownNode,
  context: NormalizeContext,
): MarkdownNode[] | null => {
  if (node.type !== 'blockquote') return null
  const [first, ...remaining] = node.children ?? []
  if (first?.type !== 'paragraph') return null
  const firstText = first.children?.find((child) => child.type === 'text')
  const marker = firstText?.value?.match(/^\[!([a-z0-9_-]+)\][+-]?\s*/i)
  if (!firstText || !marker) return null
  if (context.report) {
    addUnique(context.report.callouts, nodeFirstLine(node, context.source))
  }

  const type = marker[1].toLowerCase()
  const title = firstText.value?.slice(marker[0].length).trim() ?? ''
  const label = calloutLabels[type] ?? type
  firstText.value = title ? `${label}：${title}` : label
  return [{ ...node, children: [first] }, ...remaining]
}

const normalizeChildren = (
  children: MarkdownNode[],
  imageReferences: Set<string>,
  linkReferences: Set<string>,
  context: NormalizeContext,
): MarkdownNode[] =>
  children.flatMap((node) => {
    if (node.type === 'image' || node.type === 'imageReference') {
      if (context.report) {
        addUnique(context.report.removedImages, nodeSource(node, context.source))
      }
      return []
    }
    if (
      node.type === 'definition' &&
      node.identifier &&
      imageReferences.has(node.identifier.toLowerCase()) &&
      !linkReferences.has(node.identifier.toLowerCase())
    ) {
      if (context.report) {
        addUnique(
          context.report.removedImages,
          nodeFirstLine(node, context.source),
        )
      }
      return []
    }

    if (node.type === 'text' && node.value) {
      node.value = normalizeObsidianText(node.value, context.report)
    }
    if (node.children) {
      node.children = normalizeChildren(
        node.children,
        imageReferences,
        linkReferences,
        context,
      )
    }
    if (node.type === 'paragraph' && node.children?.length === 0) return []

    return normalizeCallout(node, context) ?? [node]
  })

const normalizeMarkdownSource = (
  markdown: string,
  report?: MarkdownImportReport,
) => {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkStringify, { bullet: '-', fences: true })
  const root = processor.parse(markdown) as unknown as MarkdownNode
  const imageReferences = new Set<string>()
  const linkReferences = new Set<string>()
  collectReferences(root, imageReferences, linkReferences)
  root.children = normalizeChildren(
    root.children ?? [],
    imageReferences,
    linkReferences,
    { source: markdown, report },
  )
  return processor.stringify(root as unknown as Root).trim()
}

export const normalizeMarkdownImport = (markdown: string) =>
  normalizeMarkdownSource(markdown)

export const analyzeMarkdownImport = (
  markdown: string,
): MarkdownImportReport => {
  const report = createReport()
  normalizeMarkdownSource(markdown.replace(/^\uFEFF/, ''), report)
  return report
}

export const readMarkdownFileWithReport = async (file: File) => {
  let markdown: string
  try {
    markdown = await file.text()
  } catch {
    throw new Error(text.markdownImport.readError)
  }

  const report = createReport()
  try {
    const result = normalizeMarkdownSource(
      markdown.replace(/^\uFEFF/, ''),
      report,
    )
    if (!result) throw new Error('empty')
    return { content: result, report }
  } catch {
    throw new Error(text.markdownImport.emptyError)
  }
}
