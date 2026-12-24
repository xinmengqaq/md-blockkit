export type SlashMenuAnchorRect = {
  x: number
  y: number
  width: number
  height: number
  top: number
  right: number
  bottom: number
  left: number
}

export type SlashMenuState = {
  blockId: string
  itemId: string | null
  historyKey: string
  anchorRect: SlashMenuAnchorRect | null
  // 捕获阶段打开菜单时记录内容版本：React 可能在子块提交 `/` 前先刷新菜单状态。
  openedContentRevision: number
  activeIndex: number
}
