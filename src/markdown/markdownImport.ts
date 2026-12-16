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

const normalizeObsidianText = (value: string) =>
  value
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, alias) =>
      String(alias ?? target).trim(),
    )

const normalizeCallout = (node: MarkdownNode): MarkdownNode[] | null => {
  if (node.type !== 'blockquote') return null
  const [first, ...remaining] = node.children ?? []
  if (first?.type !== 'paragraph') return null
  const firstText = first.children?.find((child) => child.type === 'text')
  const marker = firstText?.value?.match(/^\[!([a-z0-9_-]+)\][+-]?\s*/i)
  if (!firstText || !marker) return null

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
): MarkdownNode[] =>
  children.flatMap((node) => {
    if (node.type === 'image' || node.type === 'imageReference') return []
    if (
      node.type === 'definition' &&
      node.identifier &&
      imageReferences.has(node.identifier.toLowerCase()) &&
      !linkReferences.has(node.identifier.toLowerCase())
    ) {
      return []
    }

    if (node.type === 'text' && node.value) {
      node.value = normalizeObsidianText(node.value)
    }
    if (node.children) {
      node.children = normalizeChildren(
        node.children,
        imageReferences,
        linkReferences,
      )
    }
    if (node.type === 'paragraph' && node.children?.length === 0) return []

    return normalizeCallout(node) ?? [node]
  })

export const normalizeMarkdownImport = (markdown: string) => {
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
  )
  return processor.stringify(root as unknown as Root).trim()
}

export const readMarkdownFile = async (file: File) => {
  if (!file.name.toLowerCase().endsWith('.md')) {
    throw new Error(text.markdownImport.extensionError)
  }

  let markdown: string
  try {
    markdown = await file.text()
  } catch {
    throw new Error(text.markdownImport.readError)
  }

  try {
    const result = normalizeMarkdownImport(markdown.replace(/^\uFEFF/, ''))
    if (!result) throw new Error('empty')
    return result
  } catch {
    throw new Error(text.markdownImport.emptyError)
  }
}

export type MarkdownImportReport = {
  removedImages: string[]
  wikiLinks: string[]
  callouts: string[]
}

export const analyzeMarkdownImport = (
  markdown: string,
): MarkdownImportReport => {
  const source = markdown.replace(/^\uFEFF/, '')
  const removedImages: string[] = []
  const wikiLinks: string[] = []
  const callouts: string[] = []
  const addUnique = (list: string[], value: string) => {
    const trimmed = value.trim()
    if (trimmed && !list.includes(trimmed)) list.push(trimmed)
  }

  for (const match of source.matchAll(/!\[\[[^\]]+\]\]/g)) {
    addUnique(removedImages, match[0])
  }
  for (const match of source.matchAll(/!\[[^\]]*\]\([^)]+\)/g)) {
    addUnique(removedImages, match[0])
  }
  const referenceIds = new Set<string>()
  for (const match of source.matchAll(/!\[[^\]]*\]\[([^\]]*)\]/g)) {
    addUnique(removedImages, match[0])
    if (match[1]) referenceIds.add(match[1].toLowerCase())
  }
  for (const id of referenceIds) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const definition = new RegExp(`^\\s*\\[${escaped}\\]:\\s*\\S+.*$`, 'im')
    const match = source.match(definition)
    if (match) addUnique(removedImages, match[0])
  }
  for (const match of source.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    if (match.index !== undefined && source[match.index - 1] === '!') continue
    addUnique(wikiLinks, match[0])
  }
  for (const match of source.matchAll(
    /^>\s*\[![a-z0-9_-]+\][+-]?[^\n]*$/gim,
  )) {
    addUnique(callouts, match[0])
  }

  return { removedImages, wikiLinks, callouts }
}

export const readMarkdownFileWithReport = async (file: File) => {
  if (!file.name.toLowerCase().endsWith('.md')) {
    throw new Error(text.markdownImport.extensionError)
  }

  let markdown: string
  try {
    markdown = await file.text()
  } catch {
    throw new Error(text.markdownImport.readError)
  }

  const report = analyzeMarkdownImport(markdown)
  try {
    const result = normalizeMarkdownImport(markdown.replace(/^\uFEFF/, ''))
    if (!result) throw new Error('empty')
    return { content: result, report }
  } catch {
    throw new Error(text.markdownImport.emptyError)
  }
}
