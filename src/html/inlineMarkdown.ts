import { safeLink } from './link'
import { sanitizeAuthorHtml } from '@/html/authorHtml'

export type InlineMarkdownOptions = {
  // HTML 剪贴板中的文本来自字面内容，不能再次被 Markdown 解释或识别自动链接
  encodeLiteralText?: (value: string) => string
}

export const inlineHtmlNodeToMarkdown = (
  node: Node,
  options?: InlineMarkdownOptions,
): string => {
  const encodeLiteralText = options?.encodeLiteralText
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? ''
    return encodeLiteralText ? encodeLiteralText(text) : text
  }
  if (!(node instanceof HTMLElement)) {
    return ''
  }

  const content = Array.from(node.childNodes)
    .map((child) => inlineHtmlNodeToMarkdown(child, options))
    .join('')
  switch (node.tagName.toLowerCase()) {
    case 'strong':
    case 'b':
      return `**${content}**`
    case 'em':
    case 'i':
      return `*${content}*`
    case 'u':
      return `<u>${content}</u>`
    case 's':
    case 'del':
      return `~~${content}~~`
    case 'code':
      return `\`${encodeLiteralText ? (node.textContent ?? '') : content}\``
    case 'a': {
      const href = safeLink(node.getAttribute('href'))
      if (!href) return content
      const destination = href.replace(/[\\()<> &]/g, (char) =>
        char === ' ' ? '%20' : '\\' + char,
      )
      return `[${content}](${destination})`
    }
    case 'br':
      return '  \n'
    case 'span': {
      const wrapper = sanitizeAuthorHtml(
        (node.cloneNode(false) as HTMLElement).outerHTML,
      )
      return wrapper.replace('</span>', () => `${content}</span>`)
    }
    case 'div':
      // 提示框等安全容器按受限 HTML 原样往返，避免序列化时丢掉边框与背景。
      return sanitizeAuthorHtml(node.outerHTML)
    default:
      return content
  }
}

export const inlineHtmlToMarkdown = (html: string) => {
  const document = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(document.body.childNodes)
    .map((node) => inlineHtmlNodeToMarkdown(node))
    .join('')
}
