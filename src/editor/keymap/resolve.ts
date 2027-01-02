import { text } from '@/text'
import type {
  EditorShortcut,
  EditorShortcutContext,
  EditorShortcutInfo,
} from '@/editor/api/types'
import {
  builtinShortcutDefinitions,
  type BuiltinShortcutDefinition,
  type ShortcutExtraModifier,
} from './definitions'

export type ShortcutInputEvent = Pick<
  EditorShortcutContext,
  'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>

export type ParsedShortcutKey = {
  canonical: string
  key: string
  mod: boolean
  ctrl: boolean
  meta: boolean
  alt: boolean
  shift: boolean
  // 仅内置默认键位可能携带；宿主覆盖后的键位严格匹配
  extraModifiers?: readonly ShortcutExtraModifier[]
}

export type ShortcutMatch = {
  index: number
  key: string
}

export type EditorKeymap = {
  matches: (commandId: string, event: ShortcutInputEvent) => boolean
  matchesExplicit: (
    commandId: string,
    event: ShortcutInputEvent,
  ) => boolean
  matchIndex: (commandId: string, event: ShortcutInputEvent) => number
  matchedKey: (commandId: string, event: ShortcutInputEvent) => string | null
  matchesDefault: (commandId: string, event: ShortcutInputEvent) => boolean
  usesDefaultKeys: (commandId: string) => boolean
}

export type ResolvedHostCommand = {
  id: string
  keys: readonly ParsedShortcutKey[]
  run: (context: EditorShortcutContext) => boolean | void
}

export type ResolvedCommand = {
  keys: readonly ParsedShortcutKey[]
  defaultKeys: readonly ParsedShortcutKey[]
  usesDefaultKeys: boolean
}

export type ResolvedShortcuts = {
  catalog: readonly EditorShortcutInfo[]
  commands: ReadonlyMap<string, ResolvedCommand>
  hostCommands: readonly ResolvedHostCommand[]
}

const namedKeys: Record<string, string> = {
  enter: 'Enter',
  return: 'Enter',
  tab: 'Tab',
  escape: 'Escape',
  esc: 'Escape',
  backspace: 'Backspace',
  delete: 'Delete',
  del: 'Delete',
  space: 'Space',
  spacebar: 'Space',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  insert: 'Insert',
  contextmenu: 'ContextMenu',
}

const normalizeKeyName = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed === ' ') return 'Space'
  if (trimmed.length === 1) {
    return /[a-z]/i.test(trimmed) ? trimmed.toUpperCase() : trimmed
  }
  const named = namedKeys[trimmed.toLowerCase()]
  if (named) return named
  if (/^f([1-9]|1[0-2])$/i.test(trimmed)) return trimmed.toUpperCase()
  return null
}

export const parseShortcutKey = (value: string): ParsedShortcutKey | null => {
  if (typeof value !== 'string') return null
  const tokens = value.split('+').map((token) => token.trim())
  if (!tokens.length || tokens.some((token) => !token)) return null
  let mod = false
  let ctrl = false
  let meta = false
  let alt = false
  let shift = false
  let keyToken: string | null = null
  for (const token of tokens) {
    switch (token.toLowerCase()) {
      case 'mod':
        mod = true
        continue
      case 'ctrl':
        ctrl = true
        continue
      case 'meta':
        meta = true
        continue
      case 'alt':
        alt = true
        continue
      case 'shift':
        shift = true
        continue
      default:
        if (keyToken !== null) return null
        keyToken = token
    }
  }
  if (keyToken === null) return null
  const key = normalizeKeyName(keyToken)
  if (key === null) return null
  const canonical = [
    mod ? 'Mod' : '',
    ctrl ? 'Ctrl' : '',
    meta ? 'Meta' : '',
    alt ? 'Alt' : '',
    shift ? 'Shift' : '',
    key,
  ]
    .filter(Boolean)
    .join('+')
  return { canonical, key, mod, ctrl, meta, alt, shift }
}

type ParsedKeysInput =
  | { status: 'absent' }
  | { status: 'disabled' }
  | { status: 'valid'; keys: ParsedShortcutKey[] }
  | { status: 'invalid' }

const parseKeysInput = (value: unknown): ParsedKeysInput => {
  if (value === undefined) return { status: 'absent' }
  if (value === null) return { status: 'disabled' }
  let items: unknown[]
  if (typeof value === 'string') items = [value]
  else if (Array.isArray(value)) items = value
  else return { status: 'invalid' }
  if (items.length === 0) return { status: 'disabled' }
  const keys: ParsedShortcutKey[] = []
  const seen = new Set<string>()
  let hadContent = false
  for (const item of items) {
    if (typeof item !== 'string') continue
    if (item.trim() !== '') hadContent = true
    const parsed = parseShortcutKey(item)
    if (!parsed || seen.has(parsed.canonical)) continue
    seen.add(parsed.canonical)
    keys.push(parsed)
  }
  if (keys.length) return { status: 'valid', keys }
  return hadContent ? { status: 'invalid' } : { status: 'disabled' }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const readString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null

const readOrder = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const readBoolean = (value: unknown): boolean | null =>
  typeof value === 'boolean' ? value : null

type BuiltinState = {
  definition: BuiltinShortcutDefinition
  index: number
  publicKeys: ParsedShortcutKey[]
  defaultMatchKeys: ParsedShortcutKey[]
  matchKeys: ParsedShortcutKey[]
  keysOverridden: boolean
  label: string
  group: string
  order: number
  showInMenu: boolean
}

type HostState = {
  id: string
  seq: number
  keys: ParsedShortcutKey[]
  label: string
  group: string
  order: number
  showInMenu: boolean
  run: (context: EditorShortcutContext) => boolean | void
}

const parseDefaultKeys = (definition: BuiltinShortcutDefinition) => {
  const publicKeys: ParsedShortcutKey[] = []
  const defaultMatchKeys: ParsedShortcutKey[] = []
  definition.keys.forEach((raw, index) => {
    const parsed = parseShortcutKey(raw)
    if (!parsed) return
    const extraModifiers = definition.extraModifiers?.[index]
    const key = extraModifiers?.length
      ? { ...parsed, extraModifiers: [...extraModifiers] }
      : parsed
    publicKeys.push(key)
    defaultMatchKeys.push(key)
  })
  for (const raw of definition.hiddenKeys ?? []) {
    const parsed = parseShortcutKey(raw)
    if (!parsed) continue
    if (
      defaultMatchKeys.some((key) => key.canonical === parsed.canonical)
    ) {
      continue
    }
    defaultMatchKeys.push(parsed)
  }
  return { publicKeys, defaultMatchKeys }
}

export const resolveShortcuts = (
  shortcuts?: readonly EditorShortcut[],
  enableSearch = false,
  readOnly = false,
): ResolvedShortcuts => {
  const builtinStates = new Map<string, BuiltinState>()
  builtinShortcutDefinitions.forEach((definition, index) => {
    if (definition.id === 'editor:find' && !enableSearch) return
    if (definition.id === 'editor:replace' && (!enableSearch || readOnly)) return
    const { publicKeys, defaultMatchKeys } = parseDefaultKeys(definition)
    builtinStates.set(definition.id, {
      definition,
      index,
      publicKeys,
      defaultMatchKeys,
      matchKeys: [...defaultMatchKeys],
      keysOverridden: false,
      label: definition.label,
      group: definition.group,
      order: definition.order,
      showInMenu: definition.showInMenu,
    })
  })

  const hostStates = new Map<string, HostState>()
  const entries: readonly EditorShortcut[] = Array.isArray(shortcuts)
    ? shortcuts
    : []
  entries.forEach((raw: unknown, index: number) => {
    if (!isRecord(raw)) return
    const id = readString(raw.id)
    if (!id || id.trim().length === 0) return
    const builtin = builtinStates.get(id)
    if (builtin) {
      const keys = parseKeysInput(raw.keys)
      if (keys.status === 'disabled') {
        builtin.publicKeys = []
        builtin.matchKeys = []
        builtin.keysOverridden = true
      } else if (keys.status === 'valid') {
        builtin.publicKeys = [...keys.keys]
        builtin.matchKeys = [...keys.keys]
        builtin.keysOverridden = true
      }
      const label = readString(raw.label)
      if (label !== null) builtin.label = label
      const group = readString(raw.group)
      if (group !== null) builtin.group = group
      const order = readOrder(raw.order)
      if (order !== null) builtin.order = order
      const showInMenu = readBoolean(raw.showInMenu)
      if (showInMenu !== null) builtin.showInMenu = showInMenu
      return
    }
    const keys = parseKeysInput(raw.keys)
    if (keys.status !== 'valid') return
    if (typeof raw.run !== 'function') return
    const run = raw.run as (context: EditorShortcutContext) => boolean | void
    const state: HostState = {
      id,
      seq: index,
      keys: [...keys.keys],
      label: readString(raw.label) ?? id,
      group: readString(raw.group) ?? text.shortcuts.groups.custom,
      order: readOrder(raw.order) ?? 1000 + index,
      showInMenu: readBoolean(raw.showInMenu) ?? true,
      run,
    }
    hostStates.delete(id)
    hostStates.set(id, state)
  })

  type SortableEntry = {
    info: EditorShortcutInfo
    command: ResolvedCommand
    rank: number
    seq: number
  }
  const sortable: SortableEntry[] = []
  for (const state of builtinStates.values()) {
    sortable.push({
      info: {
        id: state.definition.id,
        keys: state.publicKeys.map((key) => key.canonical),
        label: state.label,
        group: state.group,
        order: state.order,
        showInMenu: state.showInMenu,
        source: 'builtin',
      },
      command: {
        keys: state.matchKeys,
        defaultKeys: state.defaultMatchKeys,
        usesDefaultKeys: !state.keysOverridden,
      },
      rank: 0,
      seq: state.index,
    })
  }
  for (const state of hostStates.values()) {
    sortable.push({
      info: {
        id: state.id,
        keys: state.keys.map((key) => key.canonical),
        label: state.label,
        group: state.group,
        order: state.order,
        showInMenu: state.showInMenu,
        source: 'host',
      },
      command: {
        keys: state.keys,
        defaultKeys: [],
        usesDefaultKeys: false,
      },
      rank: 1,
      seq: state.seq,
    })
  }
  sortable.sort(
    (left, right) =>
      left.info.order - right.info.order ||
      left.rank - right.rank ||
      left.seq - right.seq,
  )

  const catalog = Object.freeze(
    sortable.map(
      ({ info }): EditorShortcutInfo =>
        Object.freeze({
          ...info,
          keys: Object.freeze([...info.keys]),
        }),
    ),
  )
  const commands = new Map<string, ResolvedCommand>()
  for (const entry of sortable) {
    commands.set(entry.info.id, {
      keys: Object.freeze([...entry.command.keys]),
      defaultKeys: Object.freeze([...entry.command.defaultKeys]),
      usesDefaultKeys: entry.command.usesDefaultKeys,
    })
  }
  const hostCommands = Object.freeze(
    Array.from(hostStates.values(), (state) => ({
      id: state.id,
      keys: Object.freeze([...state.keys]),
      run: state.run,
    })),
  )
  return { catalog, commands, hostCommands }
}

const matchesParsedKey = (
  parsed: ParsedShortcutKey,
  eventKey: string,
  event: ShortcutInputEvent,
) => {
  if (parsed.key !== eventKey) return false
  const allowsExtra = (modifier: ShortcutExtraModifier) =>
    parsed.extraModifiers?.includes(modifier) ?? false
  if (parsed.alt) {
    if (!event.altKey) return false
  } else if (event.altKey && !allowsExtra('Alt')) {
    return false
  }
  if (parsed.shift) {
    if (!event.shiftKey) return false
  } else if (event.shiftKey && !allowsExtra('Shift')) {
    return false
  }
  if (parsed.mod) {
    if (!event.ctrlKey && !event.metaKey) return false
    if (parsed.ctrl && !event.ctrlKey) return false
    if (parsed.meta && !event.metaKey) return false
    return true
  }
  if (parsed.ctrl) {
    if (!event.ctrlKey) return false
  } else if (event.ctrlKey && !allowsExtra('Ctrl')) {
    return false
  }
  if (parsed.meta) {
    if (!event.metaKey) return false
  } else if (event.metaKey && !allowsExtra('Meta')) {
    return false
  }
  return true
}

const findMatch = (
  keys: readonly ParsedShortcutKey[] | undefined,
  event: ShortcutInputEvent,
): ShortcutMatch | null => {
  if (!keys || keys.length === 0) return null
  const eventKey = normalizeKeyName(event.key)
  if (!eventKey) return null
  for (let index = 0; index < keys.length; index += 1) {
    const parsed = keys[index]
    if (parsed && matchesParsedKey(parsed, eventKey, event)) {
      return { index, key: parsed.canonical }
    }
  }
  return null
}

export const findShortcutMatch = (
  resolved: ResolvedShortcuts,
  commandId: string,
  event: ShortcutInputEvent,
): ShortcutMatch | null =>
  findMatch(resolved.commands.get(commandId)?.keys, event)

const findExplicitShortcutMatch = (
  resolved: ResolvedShortcuts,
  commandId: string,
  event: ShortcutInputEvent,
): ShortcutMatch | null => {
  const command = resolved.commands.get(commandId)
  if (!command || command.usesDefaultKeys) return null
  return findMatch(command.keys, event)
}

export const findDefaultShortcutMatch = (
  resolved: ResolvedShortcuts,
  commandId: string,
  event: ShortcutInputEvent,
): ShortcutMatch | null =>
  findMatch(resolved.commands.get(commandId)?.defaultKeys, event)

export const commandUsesDefaultKeys = (
  resolved: ResolvedShortcuts,
  commandId: string,
) => resolved.commands.get(commandId)?.usesDefaultKeys ?? false

export const createEditorKeymap = (
  readResolved: () => ResolvedShortcuts,
): EditorKeymap => ({
  matches: (commandId, event) =>
    findShortcutMatch(readResolved(), commandId, event) !== null,
  matchesExplicit: (commandId, event) =>
    findExplicitShortcutMatch(readResolved(), commandId, event) !== null,
  matchIndex: (commandId, event) =>
    findShortcutMatch(readResolved(), commandId, event)?.index ?? -1,
  matchedKey: (commandId, event) =>
    findShortcutMatch(readResolved(), commandId, event)?.key ?? null,
  matchesDefault: (commandId, event) =>
    findDefaultShortcutMatch(readResolved(), commandId, event) !== null,
  usesDefaultKeys: (commandId) =>
    commandUsesDefaultKeys(readResolved(), commandId),
})
