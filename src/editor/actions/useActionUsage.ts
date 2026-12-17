import { useEffect, useMemo, useRef, useState } from 'react'

import { actionIdSet } from './definitions'
import {
  ACTION_USAGE_STORAGE_KEY,
  createEmptyActionUsageStore,
  loadActionUsageStore,
  recordActionUsage,
  saveActionUsageStore,
  type ContextUsageStore,
} from './usage'
import type { ActionObserver } from './types'

const getUsageStorage = (): Storage | null => {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const useActionUsage = () => {
  const [usageStore, setUsageStore] = useState<ContextUsageStore>(
    createEmptyActionUsageStore,
  )
  const storeRef = useRef<ContextUsageStore>(usageStore)

  useEffect(() => {
    const loaded = loadActionUsageStore(
      getUsageStorage(),
      ACTION_USAGE_STORAGE_KEY,
      actionIdSet,
      Date.now(),
    )
    storeRef.current = loaded
    setUsageStore(loaded)
  }, [])

  const observer = useMemo<ActionObserver>(
    () => ({
      record: (actionId, now) => {
        if (!actionIdSet.has(actionId)) return
        const next = recordActionUsage(
          storeRef.current,
          actionId,
          now,
          actionIdSet,
        )
        storeRef.current = next
        setUsageStore(next)
        saveActionUsageStore(
          getUsageStorage(),
          ACTION_USAGE_STORAGE_KEY,
          next,
        )
      },
    }),
    [],
  )

  return { usageStore, observer }
}
