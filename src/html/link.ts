export const safeLink = (value?: string | null) => {
  const href = value?.trim()
  if (!href || /[\r\n\t]/.test(href)) return null
  try {
    const { protocol } = new URL(href, 'https://editor.invalid/')
    return ['http:', 'https:', 'mailto:'].includes(protocol) ? href : null
  } catch {
    return null
  }
}

export const normalizeEditorLink = (value: string) => {
  const input = value.trim()
  if (!input) return null
  return safeLink(
    /^(?:[a-z][a-z\d+.-]*:|[/#?]|\.{1,2}\/)/i.test(input)
      ? input
      : `https://${input}`,
  )
}
