import { createContext, useContext } from 'react'

import type { CodeLanguageMenuDecoration } from './types'

export const CodeLanguageMenuContext = createContext<
  CodeLanguageMenuDecoration | undefined
>(undefined)

export const useCodeLanguageMenuDecoration = () =>
  useContext(CodeLanguageMenuContext)
