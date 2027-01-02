export const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

export const plainTextToInlineHtml = (text: string) =>
  text.replace(/\r\n?/g, '\n').split('\n').map(escapeHtml).join('<br>')

export const getPlainTextFromHtml = (html: string) => {
  const document = new DOMParser().parseFromString(html, 'text/html')
  return document.body.textContent ?? ''
}
