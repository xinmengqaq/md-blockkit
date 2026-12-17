import type { ActionId } from './types'

export const ACTION_USAGE_STORAGE_KEY = 'mbk:action-usage'
export const ACTION_USAGE_VERSION = 1 as const
export const ACTION_USAGE_HALF_LIFE_DAYS = 14
export const ACTION_USAGE_MIN_SCORE = 1.2
export const ACTION_USAGE_PRUNE_SCORE = 0.1
export const ACTION_USAGE_PRUNE_IDLE_DAYS = 90
export const ACTION_USAGE_MAX_ACTIONS = 64
export const ACTION_USAGE_FREQUENT_LIMIT = 8

const MS_PER_DAY = 24 * 60 * 60 * 1000

export type ActionUsage = {
  score: number
  lastUsedAt: number
}

export type ContextUsageStore = {
  version: 1
  actions: Record<ActionId, ActionUsage>
}

export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export type KnownActionIds = {
  has: (id: string) => boolean
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const normalizeUsage = (raw: unknown): ActionUsage | null => {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as { score?: unknown; lastUsedAt?: unknown }
  if (
    !isFiniteNumber(candidate.score) ||
    candidate.score <= 0 ||
    !isFiniteNumber(candidate.lastUsedAt) ||
    candidate.lastUsedAt <= 0
  ) {
    return null
  }
  return {
    score: candidate.score,
    lastUsedAt: candidate.lastUsedAt,
  }
}

export const createEmptyActionUsageStore = (): ContextUsageStore => ({
  version: ACTION_USAGE_VERSION,
  actions: {},
})

export const decayActionScore = (usage: ActionUsage, now: number): number => {
  if (!isFiniteNumber(usage.score) || !isFiniteNumber(usage.lastUsedAt)) {
    return 0
  }
  const elapsed = Math.max(0, now - usage.lastUsedAt)
  const halfLifeMs = ACTION_USAGE_HALF_LIFE_DAYS * MS_PER_DAY
  return usage.score * Math.pow(0.5, elapsed / halfLifeMs)
}

export const pruneActionUsageStore = (
  store: ContextUsageStore,
  now: number,
  knownIds?: KnownActionIds,
): ContextUsageStore => {
  const entries: Array<[ActionId, ActionUsage]> = []
  for (const [actionId, rawUsage] of Object.entries(store.actions)) {
    if (knownIds && !knownIds.has(actionId)) continue
    const usage = normalizeUsage(rawUsage)
    if (!usage) continue
    const decayed = decayActionScore(usage, now)
    if (decayed < ACTION_USAGE_PRUNE_SCORE) continue
    if (now - usage.lastUsedAt > ACTION_USAGE_PRUNE_IDLE_DAYS * MS_PER_DAY) {
      continue
    }
    entries.push([actionId, usage])
  }

  entries.sort((a, b) => {
    const scoreDiff =
      decayActionScore(b[1], now) - decayActionScore(a[1], now)
    if (scoreDiff !== 0) return scoreDiff
    const timeDiff = b[1].lastUsedAt - a[1].lastUsedAt
    if (timeDiff !== 0) return timeDiff
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
  })

  const actions: Record<ActionId, ActionUsage> = {}
  for (const [actionId, usage] of entries.slice(0, ACTION_USAGE_MAX_ACTIONS)) {
    actions[actionId] = { ...usage }
  }
  return { version: ACTION_USAGE_VERSION, actions }
}

export const recordActionUsage = (
  store: ContextUsageStore,
  actionId: ActionId,
  now: number,
  knownIds?: KnownActionIds,
): ContextUsageStore => {
  if (knownIds && !knownIds.has(actionId)) return store
  const previous = normalizeUsage(store.actions[actionId])
  const decayed = previous ? decayActionScore(previous, now) : 0
  const next: ContextUsageStore = {
    version: ACTION_USAGE_VERSION,
    actions: {
      ...store.actions,
      [actionId]: {
        score: decayed + 1,
        lastUsedAt: now,
      },
    },
  }
  return pruneActionUsageStore(next, now, knownIds)
}

export const rankActionIds = (
  store: ContextUsageStore,
  candidateIds: readonly ActionId[],
  now: number,
  limit = ACTION_USAGE_FREQUENT_LIMIT,
): ActionId[] => {
  const seen = new Set<ActionId>()
  const scored: Array<{
    actionId: ActionId
    score: number
    lastUsedAt: number
    order: number
  }> = []

  candidateIds.forEach((actionId, order) => {
    if (seen.has(actionId)) return
    seen.add(actionId)
    const usage = normalizeUsage(store.actions[actionId])
    if (!usage) return
    const score = decayActionScore(usage, now)
    if (score < ACTION_USAGE_MIN_SCORE) return
    scored.push({
      actionId,
      score,
      lastUsedAt: usage.lastUsedAt,
      order,
    })
  })

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (b.lastUsedAt !== a.lastUsedAt) return b.lastUsedAt - a.lastUsedAt
    return a.order - b.order
  })

  return scored.slice(0, Math.max(0, limit)).map((item) => item.actionId)
}

export const loadActionUsageStore = (
  storage: StorageLike | null | undefined,
  key: string,
  knownIds: KnownActionIds,
  now: number,
): ContextUsageStore => {
  if (!storage) return createEmptyActionUsageStore()
  let raw: string | null
  try {
    raw = storage.getItem(key)
  } catch {
    return createEmptyActionUsageStore()
  }
  if (!raw) return createEmptyActionUsageStore()
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return createEmptyActionUsageStore()
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyActionUsageStore()
  }
  const candidate = parsed as { version?: unknown; actions?: unknown }
  if (candidate.version !== ACTION_USAGE_VERSION) {
    return createEmptyActionUsageStore()
  }
  if (
    !candidate.actions ||
    typeof candidate.actions !== 'object' ||
    Array.isArray(candidate.actions)
  ) {
    return createEmptyActionUsageStore()
  }

  const actions: Record<ActionId, ActionUsage> = {}
  for (const [actionId, rawUsage] of Object.entries(
    candidate.actions as Record<string, unknown>,
  )) {
    if (!knownIds.has(actionId)) continue
    const usage = normalizeUsage(rawUsage)
    if (!usage) continue
    actions[actionId] = usage
  }
  return pruneActionUsageStore(
    { version: ACTION_USAGE_VERSION, actions },
    now,
    knownIds,
  )
}

export const saveActionUsageStore = (
  storage: StorageLike | null | undefined,
  key: string,
  store: ContextUsageStore,
): boolean => {
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}
