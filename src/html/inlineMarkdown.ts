import { safeLink } from './link'
import { sanitizeAuthorHtml } from '@/html/authorHtml'

export const inlineHtmlNodeToMarkdown = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? ''
  }
  if (!(node instanceof HTMLElement)) {
    return ''
  }

  const content = Array.from(node.childNodes)
    .map(inlineHtmlNodeToMarkdown)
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
      return `\`${content}\``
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
    .map(inlineHtmlNodeToMarkdown)
    .join('')
}
