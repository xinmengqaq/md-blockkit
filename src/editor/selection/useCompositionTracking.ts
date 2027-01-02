import { useEffect, useRef } from 'react'

// 组合输入期间不提交中间内容；确认时提交一次，并屏蔽确认后迟到的同值 input
export const useCompositionTracking = (
  committedValue: string,
  resetWhen = false,
) => {
  const composingRef = useRef(false)
  const lastCommittedRef = useRef(committedValue)
  lastCommittedRef.current = committedValue

  useEffect(() => {
    if (resetWhen) composingRef.current = false
  }, [resetWhen])

  return {
    startComposition: () => {
      composingRef.current = true
    },
    endComposition: () => {
      composingRef.current = false
    },
    isComposing: () => composingRef.current,
    shouldCommit: (value: string) => {
      if (value === lastCommittedRef.current) return false
      lastCommittedRef.current = value
      return true
    },
  }
}
