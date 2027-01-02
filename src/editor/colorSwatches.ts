import { createContext } from 'react'

import {
  allowedBackgroundColors,
  allowedTextColors,
  isSafeColor,
} from '@/html/authorHtml'

export type ColorSwatches = {
  text?: readonly string[]
  background?: readonly string[]
}

export type ResolvedColorSwatches = {
  text: readonly string[]
  background: readonly string[]
}

// 非法色值不放进来：点了也存不进去，只会让人以为按钮坏了
const resolve = (
  colors: readonly string[] | undefined,
  fallback: readonly string[],
) => (colors ?? fallback).filter(isSafeColor)

export const resolveColorSwatches = (
  swatches?: ColorSwatches,
): ResolvedColorSwatches => ({
  text: resolve(swatches?.text, allowedTextColors),
  background: resolve(swatches?.background, allowedBackgroundColors),
})

export const ColorSwatchesContext = createContext<ResolvedColorSwatches>(
  resolveColorSwatches(),
)