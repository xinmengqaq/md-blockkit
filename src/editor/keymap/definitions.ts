import { text } from '@/text'

// 旧实现允许默认键位额外携带的修饰键；宿主改键后不再沿用该容忍策略
export type ShortcutExtraModifier = 'Ctrl' | 'Meta' | 'Alt' | 'Shift'

export type BuiltinShortcutDefinition = {
  id: string
  // 多键条目按顺序表达方向/变体：
  // - block:move：第一键上移，第二键下移
  // - list:indent / table:move-cell：第一键增加/前进，第二键减少/后退
  // - editor:redo / list:exit-empty：任一键触发同一动作
  keys: readonly string[]
  // 与 keys 顺序对应；缺省严格匹配修饰键
  extraModifiers?: readonly (readonly ShortcutExtraModifier[] | undefined)[]
  // 只在特定目标下生效的上下文键位，不进入快捷键目录展示
  hiddenKeys?: readonly string[]
  label: string
  group: string
  order: number
  showInMenu: boolean
}

export const builtinShortcutDefinitions: readonly BuiltinShortcutDefinition[] = [
  ...([
    ['editor:find', ['Mod+F'], text.search.find],
    ['editor:replace', ['Ctrl+H', 'Meta+Alt+F'], text.search.replace],
    ['editor:select-all', ['Mod+A'], text.textMenu.selectAll],
    ['editor:start', ['Mod+Home', 'Meta+ArrowUp'], text.textMenu.start],
    ['editor:end', ['Mod+End', 'Meta+ArrowDown'], text.textMenu.end],
    ['editor:paste-plain', ['Mod+Shift+V'], text.textMenu.pastePlain],
  ] as const).map(([id, keys, label], i) => ({
    id,
    keys,
    label,
    group: text.shortcuts.groups.basic,
    order: 50 + i,
    showInMenu: true,
  })),
  {
    id: 'editor:save',
    keys: ['Mod+S'],
    label: text.shortcuts.actions.save,
    group: text.shortcuts.groups.basic,
    order: 10,
    showInMenu: true,
  },
  {
    id: 'editor:undo',
    keys: ['Mod+Z'],
    label: text.shortcuts.actions.undo,
    group: text.shortcuts.groups.basic,
    order: 20,
    showInMenu: true,
  },
  {
    id: 'editor:redo',
    keys: ['Mod+Shift+Z', 'Mod+Y'],
    label: text.shortcuts.actions.redo,
    group: text.shortcuts.groups.basic,
    order: 30,
    showInMenu: true,
  },
  {
    id: 'editor:close-overlay',
    keys: ['Escape'],
    extraModifiers: [['Ctrl', 'Meta', 'Alt', 'Shift']],
    label: text.shortcuts.actions.closeOverlay,
    group: text.shortcuts.groups.basic,
    order: 40,
    showInMenu: true,
  },
  {
    id: 'block:move',
    keys: ['Alt+ArrowUp', 'Alt+ArrowDown'],
    extraModifiers: [['Shift'], ['Shift']],
    label: text.shortcuts.actions.moveBlock,
    group: text.shortcuts.groups.block,
    order: 110,
    showInMenu: true,
  },
  {
    id: 'block:delete-selected',
    keys: ['Delete'],
    hiddenKeys: ['Backspace'],
    label: text.shortcuts.actions.deleteSelected,
    group: text.shortcuts.groups.block,
    order: 120,
    showInMenu: true,
  },
  {
    id: 'block:split',
    keys: ['Enter'],
    label: text.shortcuts.actions.splitBlock,
    group: text.shortcuts.groups.block,
    order: 130,
    showInMenu: true,
  },
  {
    id: 'block:line-break',
    keys: ['Shift+Enter'],
    label: text.shortcuts.actions.lineBreak,
    group: text.shortcuts.groups.block,
    order: 140,
    showInMenu: true,
  },
  {
    id: 'format:bold',
    keys: ['Mod+B'],
    extraModifiers: [['Shift']],
    label: text.shortcuts.actions.bold,
    group: text.shortcuts.groups.format,
    order: 210,
    showInMenu: true,
  },
  {
    id: 'format:italic',
    keys: ['Mod+I'],
    extraModifiers: [['Shift']],
    label: text.shortcuts.actions.italic,
    group: text.shortcuts.groups.format,
    order: 220,
    showInMenu: true,
  },
  {
    id: 'format:underline',
    keys: ['Mod+U'],
    extraModifiers: [['Shift']],
    label: text.shortcuts.actions.underline,
    group: text.shortcuts.groups.format,
    order: 230,
    showInMenu: true,
  },
  {
    id: 'format:strikethrough',
    keys: ['Mod+Shift+X'],
    label: text.shortcuts.actions.strikethrough,
    group: text.shortcuts.groups.format,
    order: 240,
    showInMenu: true,
  },
  {
    id: 'format:link',
    keys: ['Mod+K'],
    extraModifiers: [['Shift']],
    label: text.shortcuts.actions.setLink,
    group: text.shortcuts.groups.format,
    order: 250,
    showInMenu: true,
  },
  {
    id: 'list:indent',
    keys: ['Tab', 'Shift+Tab'],
    extraModifiers: [
      ['Ctrl', 'Meta', 'Alt'],
      ['Ctrl', 'Meta', 'Alt'],
    ],
    label: text.shortcuts.actions.indentList,
    group: text.shortcuts.groups.list,
    order: 310,
    showInMenu: true,
  },
  {
    id: 'list:split-item',
    keys: ['Enter'],
    extraModifiers: [['Ctrl', 'Meta', 'Alt']],
    label: text.shortcuts.actions.splitListItem,
    group: text.shortcuts.groups.list,
    order: 320,
    showInMenu: true,
  },
  {
    id: 'list:exit-empty',
    keys: ['Enter', 'Backspace'],
    extraModifiers: [
      ['Ctrl', 'Meta', 'Alt'],
      ['Ctrl', 'Meta', 'Alt', 'Shift'],
    ],
    label: text.shortcuts.actions.exitEmptyListItem,
    group: text.shortcuts.groups.list,
    order: 330,
    showInMenu: true,
  },
  {
    id: 'table:insert-row-after',
    keys: ['Mod+Enter'],
    extraModifiers: [['Alt']],
    label: text.shortcuts.actions.insertRowAfter,
    group: text.shortcuts.groups.table,
    order: 410,
    showInMenu: true,
  },
  {
    id: 'table:insert-row-before',
    keys: ['Mod+Shift+Enter'],
    extraModifiers: [['Alt']],
    label: text.shortcuts.actions.insertRowBefore,
    group: text.shortcuts.groups.table,
    order: 420,
    showInMenu: true,
  },
  {
    id: 'table:move-cell',
    keys: ['Tab', 'Shift+Tab'],
    extraModifiers: [
      ['Ctrl', 'Meta', 'Alt'],
      ['Ctrl', 'Meta', 'Alt'],
    ],
    label: text.shortcuts.actions.moveTableCell,
    group: text.shortcuts.groups.table,
    order: 430,
    showInMenu: true,
  },
]
