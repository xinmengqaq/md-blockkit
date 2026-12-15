type KeyboardEventLike = {
  isComposing?: boolean
  keyCode?: number
  key?: string
  nativeEvent?: KeyboardEventLike
}

// 输入法组合期间的按键属于候选词操作，不能触发编辑器快捷键或浮层关闭
export const isComposingKeyboardEvent = (event: KeyboardEventLike) => {
  const source = event.nativeEvent ?? event
  return (
    source.isComposing === true ||
    source.keyCode === 229 ||
    source.key === 'Process'
  )
}
