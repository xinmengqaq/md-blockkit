<div align="center">

# md-blockkit

可嵌入 React 页面的块状 Markdown 编辑器。按块编辑，用 Markdown 字符串读写文档。

[![npm version](https://img.shields.io/npm/v/md-blockkit.svg)](https://www.npmjs.com/package/md-blockkit)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![React](https://img.shields.io/badge/react-%3E%3D18-61DAFB?logo=react&logoColor=222)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/typescript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[快速开始](#快速开始) · [按需加载](#按需加载) · [组件参数](#组件参数) · [宿主扩展](#宿主扩展) · [文件校验](#文件校验) · [图片与上传](#图片与上传) · [外观定制](#外观定制) · [快捷键](#快捷键) · [更新日志](./CHANGELOG.md)

<img src="./img/preview.png" alt="md-blockkit 编辑界面" width="100%" />

</div>

## 快速开始

在已有的 React 项目中安装（React 和 React DOM 均需 18 或更高版本）：

```bash
npm install md-blockkit gsap
```

引入组件和样式，用 `value` 传入 Markdown，用 `onChange` 接收修改后的全文。

```tsx
import { useState } from 'react'
import { DocumentEditor } from 'md-blockkit'
import 'md-blockkit/style.css'

export function App() {
  const [doc, setDoc] = useState('# Hello\n\n开始写正文。')

  return <DocumentEditor value={doc} onChange={setDoc} />
}
```

包采用 ESM。使用 Next.js App Router 时，编辑器入口已带 `'use client'`；上例中管理 `useState` 的组件也应是客户端组件。库及其子入口可以在无 DOM 环境导入。含 HTML 样式的正文在服务端渲染时可能显示为转义文本，建议在客户端挂载编辑器。

> **保存文档时请注意图片。** 新插入的本地图片默认使用临时 `blob:` 地址，刷新后会失效。要长期保存，请由宿主[上传图片并写回持久地址](#图片与上传)。

### 按需加载

主入口 `md-blockkit` 保持同步导入方式。需要把编辑器延后加载时，使用 `md-blockkit/editor`：

```tsx
import { lazy, Suspense, useState } from 'react'
import 'md-blockkit/style.css'

const DocumentEditor = lazy(() =>
  import('md-blockkit/editor').then((module) => ({
    default: module.DocumentEditor,
  })),
)

export function App() {
  const [doc, setDoc] = useState('')
  return (
    <Suspense fallback={null}>
      <DocumentEditor value={doc} onChange={setDoc} />
    </Suspense>
  )
}
```

编辑器会在实际需要时按需加载语法、块组件和可选功能；也可以从 `md-blockkit/loader` 预加载：

```ts
import {
  preloadEditor,
  preloadEditorFeatures,
  preloadCodeLanguages,
  supportedCodeLanguages,
} from 'md-blockkit/loader'

await preloadEditor()
await preloadEditorFeatures([
  'code-highlight',
  'markdown-import',
  'image-crop',
  'image-viewer',
  'floating-overlays',
  'code-block',
  'table-block',
  'image-block',
  'image-upload',
])
await preloadCodeLanguages(['ts', 'python'])
```

`preloadEditorFeatures` 返回 `{ loaded, failed }`，`preloadCodeLanguages` 返回 `{ loaded, unsupported, failed }`；重复或并发调用会共用同一加载请求，失败项可重试。`supportedCodeLanguages` 列出支持的规范语言名。只读或阅读模式初始打开时不会加载编辑专用能力。按需代码位于 `dist/chunks/`，自托管构建产物时需保留整个 `dist/` 目录。只需要图片草稿工具或 `gsap` 实例时，可分别从 `md-blockkit/drafts`、`md-blockkit/gsap` 导入（主入口仍导出相同的函数与实例）。

## 核心能力

- **写作**：段落、标题、引用、有序列表、无序列表、任务列表、代码块、图片、表格、折叠详情（`<details>`）和分割线。支持行内格式、链接、文字色和背景色。安全提示框 `div` 可导入、渲染并往返保存。
- **代码高亮**：支持 Go、Rust、C/C++、C#、Java、Kotlin、Swift、PHP、Ruby、Python、SQL、Bash、JavaScript/TypeScript、JSX/TSX、Markdown、YAML、JSON、HTML/CSS 和 PowerShell 等常见语言；语法按代码块实际使用的语言动态加载，未加载或未知语言先显示纯文本；代码块配色可通过 `--mbk-code-*` CSS 变量自定义。
- **表格保存**：有表头、同列对齐一致且无合并、指定列宽或格内换行的表格保存为 GFM。其余表格使用 HTML `<table>` 保留结构和样式。宿主自行渲染 Markdown 时，需允许相应的表格标签和属性。
- **块操作**：在块旁插入内容、拖动排序，批量复制、剪切、移动、转换或删除；无法保留内容的转换会说明原因。
- **右键菜单**：选中文字后在选区内或附近安全边距内右键打开文字菜单（格式、链接、颜色、剪切/复制/粘贴）；单元格可通过单击空白区域或双击选中，右键单元格会保留或建立单元格选中态并打开跟随鼠标位置的表格菜单（单元格选中态与文字选区同时存在时优先表格菜单）；右键块会先选中该块并打开块菜单，常用动作按使用频率排在顶部。代码块保留浏览器原生右键菜单。
- **阅读与图片**：可切换阅读模式隐藏编辑控件；阅读时仍可复制文字和代码、点击链接、展开详情、横向滚动表格和查看大图。图片和表格支持原地调整。
- **文件与图片**：[导入 Markdown](#导入-markdown) 前预览将发生的转换；粘贴或拖入图片后，可调整宽度、对齐、替代文本和裁剪范围。
- **宽屏嵌入**：表格列宽默认按内容分配，空间不足时在自身区域内横向滚动而非压缩列宽；长代码行自动换行，不撑宽宿主页面；多个编辑器可在同一页面独立使用。
- **宿主接口**：通过 `ref` 读取快照、插入文本或 Markdown、替换块和恢复选区。支持[自定义块展示与菜单动作](#宿主扩展)、编辑事件、光标装饰和快捷键。

## 组件参数

`<DocumentEditor />` 只需要 `value` 和 `onChange`。其余参数按需传入。

### 文档与编辑状态

| 参数 | 类型 | 默认值与作用 |
| ---------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value` | `string` | **必填**。当前文档的 Markdown 全文 |
| `onChange` | `(value: string) => void` | **必填**。接收修改后的 Markdown 全文 |
| `onSaveShortcut` | `() => void` | 在可编辑的正文、代码、单元格或详情摘要中按 `Ctrl+S` / `Cmd+S` 时通知宿主。未传入时不拦截保存键 |
| `onRequestLink` | `() => string \| null \| Promise<string \| null>` | 由宿主提供链接选择器，返回 `null` 取消。省略时使用浏览器提示框。支持 HTTP(S)、`mailto:`、锚点和以 `/`、`./`、`../` 开头的路径，裸域名自动补 HTTPS |
| `readOnly` | `boolean` | 默认 `false`。宿主强制只读，隐藏编辑工具且不显示模式切换按钮 |
| `disabled` | `boolean` | 默认 `false`。保留工具条，禁用编辑和图片操作 |
| `mode` | `'edit' \| 'read'` | 可选受控模式；传入后由宿主控制，切换按钮只调用 `onModeChange` |
| `defaultMode` | `'edit' \| 'read'` | 默认 `'edit'`。非受控模式下的初始模式 |
| `onModeChange` | `(mode: EditorMode) => void` | 请求切换模式时调用；不传时非受控模式仍可内部切换 |
| `showModeToggle` | `boolean` | 默认 `false`。为 `true` 且非 `readOnly` 时在工具条显示进入/退出阅读模式按钮 |
| `enableSearch` | `boolean` | 默认 `false`，保留浏览器查找。设为 `true` 启用[查找与替换](#查找与替换)；阅读模式和 `readOnly` 只允许查找 |
| `placeholder` | `string` | 默认 `'输入正文'`。自定义空白处的输入提示 |
| `minHeight` | `number` | 默认沿用样式中的最小高度（620px）。传入时以 px 控制文档初始/最小高度，并在可编辑状态下自动补空段落块覆盖内部空白，点击任意空行即可输入；内容超出后继续增高。`readOnly`、阅读模式或 `disabled` 时不生成空块 |
| `onEditorEvent` | `(event: EditorEvent) => void` | 通知输入、选区、组合输入、焦点和文档变化；`source` 区分输入、删除、粘贴、剪切、撤销、重做、命令和外部替换 |
| `onCaretDecorationEnd` | `(reason: 'invalid' \| 'no-space') => void` | 光标装饰因令牌失效或空间不足自动隐藏时通知 |
| `shortcuts` | `EditorShortcut[]` | 按内置命令 `id` 改键、禁用命令或绑定宿主自定义命令；不传时保持默认 |
| `showShortcutMenu` | `boolean` | 默认 `true`。设为 `false` 隐藏工具条快捷键按钮和内置概览抽屉 |

### 阅读模式

`mode` 可选受控，不传时使用 `defaultMode` 初始化的内部状态。`readOnly` 为宿主强制只读且不显示切换按钮；`showModeToggle` 开启后在工具条显示进入/退出阅读模式按钮。

阅读模式隐藏编辑控件，保留正文排版、代码高亮与展开/收起、表格横向滚动、详情展开、文字和代码复制、链接点击和查看大图。切换模式不清空正文和撤销历史，也不触发 `onChange`。阅读模式根节点带 `.block-editor--reading` 类，便于定制样式。

```tsx
<DocumentEditor
  value={doc}
  onChange={setDoc}
  defaultMode="edit"
  onModeChange={(mode) => console.log(mode)}
  showModeToggle
/>
```

### 查找与替换

传入 `<DocumentEditor value={doc} onChange={setDoc} enableSearch />` 后，点工具条的放大镜，或选中文字后右键选择「查找所选文字」。查找框内按 `Enter` / `Shift+Enter` 循环定位下一处 / 上一处，点 `Aa` 区分大小写，按 `Esc` 关闭。

查找按文字匹配，包含代码、表格和折叠详情，不跨块、列表项或单元格。链接只匹配显示文字，不搜索链接目标、图片地址或 Markdown 格式标记。

展开替换栏后，按 `Enter` 替换当前项并定位下一处。替换文字留空可删除匹配内容。**「全部替换」也会修改代码和折叠内容**，可回到正文一步撤销。

### 详情块与提示框

- **详情块**：支持 Markdown `<details>`/`<summary>`；未指定 `open` 时默认收起，编辑时点击箭头切换展开与收起，点击摘要文字可定位输入，不改变保存的默认状态。展开后可编辑内部文字、列表、代码和表格；内部暂不提供块级菜单和拖拽，图片仅展示。
- **提示框**：导入 Markdown 时保留受支持的 `div` 提示框样式（边框、背景、内边距、圆角、字重等），过滤脚本和不安全样式；导出时保留支持的样式。

### 文件与图片

| 参数 | 用途 |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| [`validateFile`](#文件校验) | 在图片解码或 Markdown 文件读取前，按宿主规则接受或拒绝文件 |
| [`onImageDraftCreate`](#接收图片草稿) | 插入、更换或应用裁剪后，接收 `ImageDraft`，由宿主决定是否上传 |
| [`imageDrafts`](#接收图片草稿) | 以 `previewUrl` 为键的 `ReadonlyMap<string, ImageDraft>`，用于查找本地原图 |
| [`onImageDraftRelease`](#何时回收预览地址) | 接收本实例不再使用的 `previewUrl`，由宿主决定是否回收 |

### 外观与兼容选项

| 参数 | 用途 |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| [`className`](#工具条位置) | 给编辑器根节点添加类名，单独设置布局或工具条位置 |
| [`colorSwatches`](#文字与背景色板) | 分别设置文字色和背景色选项；省略时各用 10 个内置颜色 |
| `portalContainer` | 弹窗、确认框、Toast、图片查看器及裁剪弹窗挂载到指定的 `HTMLElement`，默认 `document.body`。传入主题容器可继承局部变量 |
| `lockPageScroll` | 默认 `true`。设为 `false` 时由宿主自行管理弹窗滚动锁 |
| `legacyPaste` | 默认 `false`。设为 `true` 恢复旧版文本粘贴规则 |
| `legacyImageFlow` | 默认 `false`。设为 `true` 恢复插入前裁剪或确认的旧图片流程 |
| `tableWidth` | 表格整体宽度，数字按 px、字符串按 CSS 长度，默认 `'100%'`；动态列宽表格将其作为最小宽度，内容超出时在表格区域内横向滚动 |
| `tableMaxHeight` | 表格区域最大高度（px），超出后内部纵向滚动，有表头时首行吸顶；不传时不限制高度 |

<details>
<summary>从旧版本升级：两个回退开关分别改变什么？</summary>

| 操作 | 默认行为 | 开启相应回退开关后 |
| -------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 文本粘贴 | 按光标、选区、表格单元格或代码块处理 | `legacyPaste`：普通正文有文字选区时交给浏览器，否则整块插到当前块后。代码区保留原生粘贴，表格按单元格粘贴，摘要只接收单行纯文本 |
| 选择或更换图片 | 直接插入或原位替换，之后可就地裁剪 | `legacyImageFlow`：一次选一张，先裁剪再插入；GIF 先确认 |
| 粘贴或拖入图片 | 按落点插入，支持多张 | `legacyImageFlow`：拒绝粘贴图片并提示，不接管拖入 |

两个开关彼此独立。文件校验、Markdown 导入报告和草稿释放通知不受这两个开关影响。详见[更新日志](./CHANGELOG.md)。

</details>

## 宿主扩展

**只改变已有块的展示**，用 `renderBlock`。**需要写入 Markdown**，用 `actions` 或组件 `ref` 调用块命令。若内容不属于 Markdown，可用 `extensions` 注册独立扩展块，通过 `onExtensionChange(entries, markdown)` 一起保存扩展记录与正文，再用 `extensionEntries` 和 `value` 恢复。

### 自定义展示与菜单动作

下面的「插入示例」同时出现在「＋」和斜杠菜单中。插入后，TypeScript 代码块会在原生编辑区上方显示完整信息串。

```tsx
import { useState } from 'react'
import { DocumentEditor, type EditorAction } from 'md-blockkit'
import 'md-blockkit/style.css'

const actions: EditorAction[] = [
  {
    id: 'insert-example',
    label: '插入示例',
    menus: ['insert', 'slash'],
    run({ editor, insertionTarget }) {
      editor.insertBlock(
        { type: 'code', info: 'ts title="示例"', code: 'const count = 1' },
        insertionTarget,
      )
    },
  },
]

export function ArticleEditor() {
  const [doc, setDoc] = useState('')
  return (
    <DocumentEditor
      value={doc}
      onChange={setDoc}
      actions={actions}
      showSlashMenu
      renderBlock={(block, native) => {
        if (block.type !== 'code' || block.language !== 'ts') return native
        return <section><strong>{block.info}</strong>{native}</section>
      }}
    />
  )
}
```

`renderBlock(block, native, readOnly, editor)` 也适用于详情中的原生子块。返回 `native`、`null` 或 `undefined` 使用原生展示；也可以包裹 `native` 或返回自己的交互组件。内容高度随组件展开和收起而变化。自定义区域的按键由宿主处理，保留的原生编辑区仍响应编辑器快捷键。自定义写入控件应遵守 `readOnly`。

| `menus` 取值 | 入口与目标 |
| --- | --- |
| `insert` | 「＋」菜单，按点击位置插到块前或块后 |
| `slash` | 开启 `showSlashMenu` 后，在空块首字输入 `/`。使用 `insertionTarget` 提交会替换触发块 |
| `context` | 块、多块或文字右键菜单；文字菜单提供 `selectedText` |
| `selection` | 块选区工具栏，默认插到最后一个选中块之后 |
| `code` | 原生代码块操作区，目标是对应代码块 |

每个动作使用唯一的 `id`。可用 `when({ menu, block, blocks, selectedText })` 决定是否显示，例如 `when: ({ block }) => block.language === 'ts'`。`blocks` 按文档顺序排列，`block` 是其中第一块。`run` 还会收到 `editor`、`insertionTarget` 和可为空的焦点凭证 `focus`。只读、阅读或禁用状态下不显示宿主动作。

### 读写块与异步弹窗

通过 `useRef<DocumentEditorHandle>(null)` 创建引用并传给 `<DocumentEditor ref={ref} ... />`。`ref.current`、渲染回调和菜单动作提供相同的编辑接口。`DocumentEditorHandle`、`EditorBlockInfo`、`EditorAction` 等类型可从 `md-blockkit` 或 `md-blockkit/editor` 导入。

- `getDocumentSnapshot()` 返回 `{ revision, blocks }`。块提供 `type`、`path`、`text`、`markdown`、`ref`，详情子块在 `children` 中。代码块另有语言 `language`、完整信息串 `info` 和正文 `code`。请直接读取新增字段，对象展开或 JSON 序列化不会包含它们。
- `insertBlock(input, target?)` 和 `replaceBlock(block.ref, input)` 接受单块 `{ markdown }` 或 `{ type: 'code', code, language?, info? }`。如同时提供 `language` 和 `info`，语言必须一致。多块请用 `insertMarkdown(markdown, target?)`，整次插入可一步撤销。
- 省略插入目标会追加到文末。指定位置用 `captureInsertionTarget(block.ref, 'before' | 'after')`，默认在块后。`captureBlockTarget()` 和 `captureInsertionTarget()` 不传块引用时使用当前选区所在的块。捕获失败返回 `null`，不要把它改成 `undefined` 后继续提交。

在宿主弹窗拿走焦点**之前**捕获目标。下面的 `choose` 由宿主提供，弹窗关闭后返回 Markdown，取消时返回 `null`：

```ts
import type { DocumentEditorHandle } from 'md-blockkit'

async function insertFromDialog(
  editor: DocumentEditorHandle,
  choose: () => Promise<string | null>,
) {
  const target = editor.captureInsertionTarget()
  if (!target) return false
  const focus = editor.captureFocus()
  try {
    const markdown = await choose()
    return markdown !== null && editor.insertMarkdown(markdown, target)
  } finally {
    if (focus) editor.restoreFocus(focus)
  }
}
```

失焦本身不会让块目标过期。**任何内容版本变化**（包括其他块修改、撤销或重做）都会使旧块引用和插入目标失效。写入失败返回 `false`，不会改写其他位置；应提示用户重新选择目标。`restoreFocus` 仅在原编辑区域仍可用且原块未变化时恢复文字选区或代码光标。`insertText` 仍需当前选区的 `expectedToken`，不适用于跨弹窗的块操作。

在同一位置切换文档时，传入稳定的 `documentKey`（字符串或数字，例如文章 ID）。切换该值会重新挂载编辑器，重置历史并使旧目标失效，即使两份 Markdown 完全相同。不要用每次输入都变化的正文作为键。

## 文件校验

编辑器检查文件能否处理。**大小、数量、权限和剩余额度由宿主决定**，通过可选的 `validateFile` 接入。下面的 5 MiB 和 1 MiB 只是示例，不是编辑器的默认上限。

```tsx
<DocumentEditor
  value={doc}
  onChange={setDoc}
  validateFile={({ file, purpose }) => {
    if (purpose === 'image' && file.size > 5 * 1024 * 1024) {
      return { allowed: false, reason: '图片不能超过 5 MiB' }
    }
    if (purpose === 'markdown' && file.size > 1024 * 1024) {
      return { allowed: false, reason: 'Markdown 文件不能超过 1 MiB' }
    }
    return true
  }}
/>
```

| 文件入口 | 编辑器先检查 | 传给宿主的 `purpose` / `action` | 允许后 |
| -------------------------- | --------------------------------------- | ------------------------------- | -------------------------- |
| 选择、粘贴、拖入或更换图片 | 文件非空，格式为 JPEG、PNG、WebP 或 GIF | `image` / `insert` 或 `replace` | 浏览器解码，再插入或替换 |
| 导入 Markdown 文件 | 扩展名为 `.md`，不区分大小写 | `markdown` / `import` | 读取、解析，必要时确认覆盖 |

- **返回结果**：可同步或异步返回 `boolean` 或 `{ allowed: boolean; reason?: string }`。拒绝原因按纯文本展示；抛错视为本次操作失败，可以重试。
- **多文件**：逐张校验，跳过被拒绝或处理失败的图片。全部失败时不改正文、选区或历史，也不创建草稿。
- **等待期间**：取消、切换文档、目标被删除、只读、禁用、卸载或被新操作取代后，旧结果不再写回。

<details>
<summary>查看 TypeScript 类型</summary>

以下类型可从 `md-blockkit` 直接导入：

```ts
type FileValidatePurpose = 'image' | 'markdown'
type FileValidateAction = 'insert' | 'replace' | 'import'

type FileValidateRequest = {
  file: File
  purpose: FileValidatePurpose
  action: FileValidateAction
}

type FileValidateDecision = boolean | { allowed: boolean; reason?: string }

type ValidateFile = (
  request: FileValidateRequest,
) => FileValidateDecision | Promise<FileValidateDecision>
```

</details>

### 导入 Markdown

**用 `value` 载入已有文档**不会触发 `validateFile`，也不会生成导入报告。**从工具条选择 `.md` 文件**才会走文件校验和导入流程。

空文档直接导入。已有正文时，编辑器会先确认是否覆盖，并列出将移除的图片引用、将转换的 Wiki 链接和提示块（callout）。每类展示前 5 项，其余显示数量。代码示例不会被计入，普通链接仍在使用的引用定义会保留。

取消、校验被拒或读取失败时，原文与历史保持不变。读取期间正文已变化，旧结果也不会覆盖新内容。

## 图片与上传

编辑器负责选图、预览和裁剪。**宿主负责图片上传、存储和地址写回。** 保存 Markdown 不会自动上传图片。

### 接收图片草稿

1. 通过 `onImageDraftCreate` 接收草稿。要上传当前图片，请使用 `draft.uploadBlob`。
2. 按 `previewUrl` 保存草稿，通过 `imageDrafts` 传回编辑器，方便重新裁剪时找到原图。
3. 上传完成后，确认图片仍在当前文档中，再把对应的临时地址替换为持久地址，保留上传期间的其他编辑。

| `ImageDraft` 字段 | 内容 |
| ----------------- | ---------------------------------- |
| `id` | 草稿标识 |
| `originalFile` | 最初选择的原文件 |
| `uploadBlob` | 待上传的图片数据，未裁剪时为原文件 |
| `previewUrl` | 写入 Markdown 的本地预览地址 |
| `type` | `'static'` 或 `'gif'` |
| `alt` | 可选的替代文本 |

<details>
<summary>完整示例：在单个编辑器中保存和回收本地草稿</summary>

```tsx
import { useCallback, useState } from 'react'
import { DocumentEditor, releaseImageDraft, type ImageDraft } from 'md-blockkit'
import 'md-blockkit/style.css'

export function App() {
  const [doc, setDoc] = useState('')
  const [drafts, setDrafts] = useState(() => new Map<string, ImageDraft>())

  const onImageDraftCreate = useCallback((draft: ImageDraft) => {
    setDrafts((current) => new Map(current).set(draft.previewUrl, draft))
    // 如需上传，在这里将 draft.uploadBlob 交给自己的上传服务。
  }, [])

  const onImageDraftRelease = useCallback(
    (previewUrl: string) => {
    const draft = drafts.get(previewUrl)
    if (!draft) return
    releaseImageDraft(draft)
    setDrafts((current) => {
      const next = new Map(current)
      next.delete(previewUrl)
      return next
    })
    },
    [drafts],
  )

  return (
    <DocumentEditor
      value={doc}
      onChange={setDoc}
      imageDrafts={drafts}
      onImageDraftCreate={onImageDraftCreate}
      onImageDraftRelease={onImageDraftRelease}
    />
  )
}
```

</details>

### 何时回收预览地址

`onImageDraftRelease(previewUrl)` 表示**当前实例不再引用该地址**，不代表文件已被删除。若草稿由多个实例共享，请在所有使用方都不再需要时回收。

- 正文中还有副本、撤销或重做仍能恢复图片，或查看器、确认弹窗仍在使用图片时，不会提前通知。
- 同一地址每次从有引用变为无引用时通知一次。卸载时会通知本实例仍在引用的地址，不会通知从未使用过的宿主草稿。
- 编辑器只清除内部缓存和裁剪记忆，不回收宿主的预览地址。裁剪源、旧版 GIF 预览等临时地址由编辑器自行回收。

可从 `md-blockkit` 导入以下工具：

| 函数 | 作用 |
| ------------------------------------------- | -------------------------------- |
| `createImageDraft(file, uploadBlob?, alt?)` | 从原文件和可选的处理结果创建草稿 |
| `getImageDraftUrl(draft)` | 取出预览地址 |
| `releaseImageDraft(draft)` | 回收单个草稿的预览地址 |
| `releaseAllImageDrafts(drafts)` | 批量回收预览地址 |

### 图片编辑

从顶部工具条、块菜单、剪贴板或系统文件拖放插入图片。默认直接插入并选中，不先弹出裁剪框。多张图片按原顺序插入，整次操作可一步撤销。GIF 保留动画，不支持裁剪。

> **远程图片**：普通展示使用文档中的地址。如果没有可用的本地原图，重新裁剪时编辑器可能通过 `fetch` 读取成品图，受 CORS 和 CSP 限制。已裁掉的部分无法从成品图恢复。

<details>
<summary>粘贴和拖入：图片会插到哪里？</summary>

粘贴优先使用剪贴板中的图片文件，忽略同一剪贴板里的 HTML `<img>`。

| 当前位置 | 插入结果 |
| ------------------------ | -------------------------------- |
| 段中文字光标 | 拆开段落，将图片插在前后文字之间 |
| 文字选区或多块选区 | 仅替换选中内容 |
| 表格单元格、图片或分割线 | 保留当前块，在其后插入图片 |
| 代码输入区、详情摘要 | 粘贴不会创建图片块 |
| 空段落或文末临时空段 | 用图片替换空段落 |
| 空文档 | 图片成为第一块 |
| 无有效目标 | 不插入，也不自动追加到文末 |

拖入只接管系统图片文件。块的上半区表示插到块前，下半区表示插到块后，插入线会标出位置。等待期间只在目标处显示「处理中」，不锁定编辑器。

</details>

<details>
<summary>排版、更换、查看大图与继续写作</summary>

- **排版**：选中图片后可左对齐、居中或右对齐。拖动边缘手柄，或输入 1–100 的整数百分比设置宽度。也可选 `100%`、`75%`、`50%`。长图按原比例展示，调整宽度不重新编码。
- **提交与取消**：拖动结束、输入后按 `Enter` 或失焦时提交一次。`Esc` 可取消调整，指针操作被取消时恢复原宽度。替代文本即时预览，连续输入合并为一次撤销，`Esc` 可还原原值。
- **更换**：新图解码成功前保留旧图。替换后保留位置、对齐、宽度和替代文本，可一步撤销。加载失败时可原位重试、更换或移除；重试不产生历史记录。
- **查看大图**：双击图片或点「查看大图」。支持适合宽度、原尺寸、缩放、平移和长图滚动。透明 PNG 显示棋盘格背景。按 `Esc`、点关闭按钮或遮罩退出。
- **继续写作**：图片块聚焦时按 `Enter` 进入下一可编辑块。如果后面没有可编辑块，创建临时空段落；未输入就失焦或按 `Esc` 会移除它，不触发 `onChange`。工具条中的 `Enter` 只操作当前控件。

图片对齐与宽度会写入 Markdown 中的 HTML：

```html
<p style="text-align:center"><img src="..." alt="..." style="width:80%" /></p>
```

</details>

<details>
<summary>就地裁剪、重置原图与输出格式</summary>

- 点「裁剪图片」后拖动裁剪框或边缘。`Enter` 应用，`Esc` 取消。「更多设置…」与图片上的裁剪框共享同一份状态。
- 默认保留完整原图比例，不强制 4:3。当前实例按草稿记住裁剪框、旋转和比例，不保存弹窗的缩放滑块位置。
- 预览时不反复编码。应用时按原图分辨率输出，PNG 保留透明度，JPEG 和 WebP 沿用原格式。重置为完整原图时直接使用 `originalFile`，不重新编码。
- 有改动时，应用裁剪生成新草稿，一步撤销恢复旧图。未修改就应用，不创建草稿或历史记录。取消、禁用或卸载后，处理结果不会再写回。

</details>

## 外观定制

### 工具条位置

导入 Markdown、上传图片和快捷键按钮默认悬浮在右上角。要避免遮挡正文，给指定实例添加类名，让工具条在正文上方单独占一行：

```tsx
<DocumentEditor className="article-editor" value={doc} onChange={setDoc} />
```

```css
.article-editor .block-editor__utility-bar {
  position: static;
  justify-content: flex-end; /* 靠右，改为 flex-start 则靠左 */
  margin-bottom: 12px;
}
```

### 文字与背景色板

`colorSwatches` 只决定文字右键菜单显示哪些颜色，不会移除已有文档中的其他合法颜色。文字色和背景色可以分别设置。

```tsx
<DocumentEditor
  value={doc}
  onChange={setDoc}
  colorSwatches={{
    text: ['#a7543a', '#2b2a28', '#2563eb'],
    background: ['#fdf6e3', '#dfded9'],
  }}
/>
```

支持 `#rgb`、`#rrggbb`、`#rrggbbaa`、`rgb()` 和 `hsl()`，不合法的值会被过滤。

块右键菜单的「常用」宫格会按成功执行过的动作使用频率自动排序，记录保存在浏览器本地，不包含正文内容；没有历史时不显示「常用」宫格。

### 主题

引入 `md-blockkit/style.css` 后，覆盖 `--mbk-*` 变量即可调整编辑器界面。主题默认值见 [variables.css](./src/styles/variables.css)；代码块配色使用 `--mbk-code-*`，浅色主题请同时覆盖背景、正文和语法高亮颜色，避免对比度不足。

```css
:root {
  --mbk-color-primary: #292826;
  --mbk-color-accent: #a7543a;
  --mbk-color-text: #2b2a28;
  --mbk-color-text-muted: #706d68;
  --mbk-color-surface: #ffffff;
  --mbk-color-border: #dfded9;
  --mbk-color-danger: #b63b3b;
  --mbk-radius-md: 4px;
}
```

排版可覆盖 `--mbk-paragraph-font-size`、`--mbk-paragraph-line-height`、`--mbk-h1-font-size` 至 `--mbk-h6-font-size` 及对应 `line-height`、`--mbk-heading-margin`、`--mbk-block-padding`、`--mbk-quote-border`、`--mbk-table-cell-padding`、`--mbk-table-width`、`--mbk-table-max-height`。选中效果使用 `--mbk-selection-bg` 和 `--mbk-selection-outline`；块柄、工具条和浮层分别使用 `--mbk-handle-*`、`--mbk-utility-*`、`--mbk-toolbar-*`、`--mbk-modal-*`、`--mbk-toast-*`、`--mbk-viewer-*`、`--mbk-crop-*`。

稳定样式钩子：`.block-editor`、`.block-editor--reading`、`.block-editor--readonly`、`.block-editor__utility-bar`、`.block-editor__block[data-selected="true"]`、`.block-editor__block-handle[aria-expanded]`、`.block-editor__code-expand[aria-expanded]`、`.block-editor__caret-decoration` 和 `.block-editor__list li[data-indent]`。其他内部结构及父子层级可能调整。

浅色代码块示例：

```css
:root {
  --mbk-code-bg: #f6f8fa;
  --mbk-code-header-bg: #eaeef2;
  --mbk-code-border: #d0d7de;
  --mbk-code-divider: #d0d7de;
  --mbk-code-text: #1f2328;
  --mbk-code-muted: #57606a;
  --mbk-code-control-hover-bg: #d8dee4;
  --mbk-code-control-hover-text: #1f2328;
  --mbk-code-caret: #1f2328;
  --mbk-code-token-comment: #6e7781;
  --mbk-code-token-punctuation: #1f2328;
  --mbk-code-token-constant: #cf222e;
  --mbk-code-token-number: #0550ae;
  --mbk-code-token-string: #0a3069;
  --mbk-code-token-operator: #0550ae;
  --mbk-code-token-keyword: #cf222e;
  --mbk-code-token-function: #8250df;
  --mbk-code-token-variable: #953800;
}
```

也可以只在某个编辑器外套一层类名覆盖变量，实现单实例主题：

```css
.light-code-editor {
  --mbk-code-bg: #f6f8fa;
  --mbk-code-text: #1f2328;
  --mbk-code-token-keyword: #cf222e;
}
```

```tsx
<div className="light-code-editor">
  <DocumentEditor value={doc} onChange={setDoc} />
</div>
```

### 动效与滚动联动

`md-blockkit` 导出的 `gsap` 与编辑器共用同一个实例。可以在该实例上注册插件，也可以调整 `gsap.ticker.fps()` 或 `gsap.globalTimeline.timeScale()`。这些全局设置会影响所有共用该实例的动画。

```ts
import { gsap } from 'md-blockkit'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

gsap.to('.hero', {
  scrollTrigger: { trigger: '.hero', scrub: true },
  opacity: 0.2,
})
```

主入口与 `md-blockkit/gsap` 导出同一个共享实例；只需要获取 `gsap` 而不加载编辑器时，可从 `md-blockkit/gsap` 导入。

## 快捷键

在编辑器工具条中打开「快捷键概览」可查看完整列表。下表中的 `Ctrl` 在 macOS 上对应 `Cmd`。可通过 `shortcuts` 改键、禁用命令或绑定宿主命令，通过 `showShortcutMenu={false}` 隐藏工具条按钮和内置概览抽屉。

| 快捷键 | 操作 |
| ------------------------------ | ----------------------------------- |
| `Ctrl+S` | 触发 `onSaveShortcut`（需传入回调） |
| `Ctrl+Z` | 撤销 |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 重做 |
| `Ctrl+F` / `Ctrl+H` | 启用 `enableSearch` 后查找 / 替换；macOS 替换用 `Cmd+Option+F` |
| `Ctrl+A` | 在正文中选中当前编辑器的全部块 |
| `Ctrl+Home` / `Ctrl+End` | 在正文中移到文首 / 文末；macOS 也可用 `Cmd+↑` / `Cmd+↓` |
| `Ctrl+Shift+V` | 无格式粘贴，按纯文本插入，不解析 Markdown |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | 加粗 / 斜体 / 下划线 |
| `Ctrl+Shift+X` | 删除线 |
| `Ctrl+K` | 链接 |
| `Alt+↑` / `Alt+↓` | 移动当前块 |
| `Delete` | 删除选中的块 |
| `Enter` / `Shift+Enter` | 拆分文本块 / 块内换行 |
| `Tab` / `Shift+Tab` | 调整列表缩进或切换表格单元格 |
| 列宽手柄聚焦时 `←` / `→` | 每次调整 10 px |
| `Esc` | 关闭浮层或取消当前操作 |

选中文字后，右键菜单可「复制为纯文本」或「复制为 Markdown」，普通复制仍保留原有行为。代码输入框和表格单元格保留各自的全选与光标导航操作。

## 开发

在仓库根目录运行：

```bash
npm install
npm run dev        # 启动 Playground
npm run test:run   # 运行测试
npm run typecheck  # 类型检查
npm run lint       # 代码检查
npm run build      # 构建到 dist/
```

`npm run build` 先检查类型，再通过 `vite.lib.config.ts` 构建多个入口和按需 chunk 到 `dist/`（入口文件与 `dist/chunks/`，样式为单一 `dist/md-blockkit.css`）。`prepublishOnly` 在发布前依次执行测试和构建，任一步失败都会中止发布。

<details>
<summary>目录与公开入口</summary>

公开入口包括主入口 [src/index.ts](./src/index.ts) 和按需子入口 `md-blockkit/editor`、`md-blockkit/loader`、`md-blockkit/drafts`、`md-blockkit/gsap`；样式入口为 `md-blockkit/style.css`。主入口保留现有导出。测试位于 `tests/`，按源码领域组织。

| 目录 | 职责 |
| -------------- | ---------------------------------------------- |
| `src/model` | 块类型、工厂、命令和历史 |
| `src/markdown` | Markdown 与块的相互转换 |
| `src/html`     | HTML 净化、纯文本、行内格式转换和代码高亮      |
| `src/images` | 图片草稿与裁剪 |
| `src/editor` | React 编辑器、文档会话、输入、选区、块和工具条 |
| `src/lazy`     | 按需功能加载、缓存、预加载与 React hook        |
| `src/ui` | 通用按钮、弹层和提示 |
| `src/styles` | CSS 变量和代码高亮 |

</details>

<details>
<summary>运行时依赖与构建工具</summary>

React、React DOM 和 GSAP 在构建时外置。其余运行时代码随库打包并按需分块，接入时无需逐个安装。

| 用途 | 依赖 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 组件渲染 | [React](https://react.dev/)、React DOM |
| Markdown 解析与序列化 | [unified](https://github.com/unifiedjs/unified)、[remark-parse](https://github.com/remarkjs/remark/tree/main/packages/remark-parse)、[remark-stringify](https://github.com/remarkjs/remark/tree/main/packages/remark-stringify)、[remark-gfm](https://github.com/remarkjs/remark-gfm) |
| HTML 净化 | [DOMPurify](https://github.com/cure53/DOMPurify) |
| 图片裁剪 | [react-easy-crop](https://github.com/ValentinH/react-easy-crop) |
| 工具条定位与图标 | [@floating-ui/react-dom](https://github.com/floating-ui/floating-ui)、[lucide-react](https://lucide.dev/) |
| 代码编辑与高亮 | [react-simple-code-editor](https://github.com/react-simple-code-editor/react-simple-code-editor)、[refractor](https://github.com/wooorm/refractor)、[hast-util-to-html](https://github.com/syntax-tree/hast-util-to-html) |
| 动画 | [GSAP](https://github.com/greensock/GSAP)、[@gsap/react](https://github.com/greensock/react) |

开发构建使用 Vite、TypeScript、Vitest、ESLint 和 Prettier。

</details>

## 许可证

[MIT](./LICENSE)
