import { toHtml } from 'hast-util-to-html'
import { refractor } from 'refractor/core'
import bash from 'refractor/bash'
import clike from 'refractor/clike'
import css from 'refractor/css'
import java from 'refractor/java'
import javascript from 'refractor/javascript'
import json from 'refractor/json'
import jsx from 'refractor/jsx'
import markdown from 'refractor/markdown'
import markup from 'refractor/markup'
import powershell from 'refractor/powershell'
import python from 'refractor/python'
import sql from 'refractor/sql'
import tsx from 'refractor/tsx'
import typescript from 'refractor/typescript'
import yaml from 'refractor/yaml'

// 语法相互继承，注册顺序不能乱：clike 先于 javascript，markup 先于 jsx / markdown
const LANGUAGES = [
  clike,
  markup,
  css,
  javascript,
  typescript,
  jsx,
  tsx,
  json,
  yaml,
  markdown,
  java,
  python,
  sql,
  bash,
  powershell,
]

LANGUAGES.forEach((syntax) => refractor.register(syntax))

const LANGUAGE_ALIASES: Record<string, string> = {
  bash: 'bash',
  css: 'css',
  htm: 'markup',
  html: 'markup',
  java: 'java',
  javascript: 'javascript',
  js: 'javascript',
  json: 'json',
  jsx: 'jsx',
  markdown: 'markdown',
  md: 'markdown',
  markup: 'markup',
  powershell: 'powershell',
  ps1: 'powershell',
  py: 'python',
  python: 'python',
  shell: 'bash',
  sh: 'bash',
  sql: 'sql',
  ts: 'typescript',
  tsx: 'tsx',
  typescript: 'typescript',
  xml: 'markup',
  yaml: 'yaml',
  yml: 'yaml',
  zsh: 'bash',
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>]/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character] ?? character,
  )

export const normalizeCodeLanguage = (language?: string | null) =>
  LANGUAGE_ALIASES[language?.trim().toLowerCase() ?? '']

export const highlightCode = (code: string, language?: string | null) => {
  const normalizedLanguage = normalizeCodeLanguage(language)

  if (!normalizedLanguage || !refractor.registered(normalizedLanguage)) {
    return escapeHtml(code)
  }

  return toHtml(refractor.highlight(code, normalizedLanguage))
}
