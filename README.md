<div align="center">

# md-blockkit

块状文档编辑器。标题、列表、图片、表格按块来写。

[![npm version](https://img.shields.io/npm/v/md-blockkit.svg)](https://www.npmjs.com/package/md-blockkit)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![React](https://img.shields.io/badge/react-%3E%3D18-61DAFB?logo=react&logoColor=222)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/typescript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

</div>

## 项目简介

`md-blockkit` 是一个可以嵌进 React 页面的文档编辑器。屏幕上按块来写：标题、列表、图片、表格等。

## 展示

<p align="center">
  <img src="./img/preview.png" alt="md-blockkit 编辑界面" width="100%" />
</p>

块工具条、文字格式、表格和图片裁剪都在编辑区内完成。

## 核心能力

| 模块          | 说明                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| 块类型        | 段落、标题、引用、有序/无序/任务列表、代码、图片、表格、分割线。                                       |
| 工具条        | 移动、删除、转换块；给文字加格式；改表格和图片。                                                       |
| 导入 Markdown | 选择 `.md` 文件写入当前文档。先校验扩展名与宿主 `validateFile`，已有正文时确认覆盖并列出将移除的图片引用、将转换的 Wiki 链接 / callout。 |
| 图片          | 上传、块菜单上传、粘贴图片文件、拖入图片文件一步插入；选中后可改替代文本、对齐、宽度（拖动或输入百分比）、就地裁剪、查看大图、更换、移除。GIF 保留动画，不裁剪。 |
| 外观          | CSS 变量，可改颜色和圆角。                                                                             |

## 快速开始

```bash
npm install md-blockkit gsap
```

需要 `react` 与 `react-dom` `>= 18`，以及 `gsap` `>= 3.12`。

包为纯 ESM。`react` / `react-dom` / `gsap` 由宿主提供，其余依赖已打进产物。`gsap` 必须外置安装：它自带全局 ticker 和插件注册表，内联会让页面出现两套动画时钟。

如果你在 Next.js App Router 中使用，编辑器已带 `"use client"` 声明，导入即可。

```tsx
import { useState } from 'react'
import { DocumentEditor } from 'md-blockkit'
import 'md-blockkit/style.css'

export function App() {
  const [doc, setDoc] = useState('# Hello\n\n开始写正文。')

  return <DocumentEditor value={doc} onChange={setDoc} placeholder="输入正文" />
}
```

不传图片参数也可以写文字。这时插进去的图只是浏览器临时地址（`blob:`），刷新页面会丢失。

本地调试：

```bash
npm install
npm run dev
```

## 图片

编辑器负责选图、裁剪，以及在页面里预览。它不会去传文件，也不会在保存文档时顺手处理图片。

支持 JPG、JPEG、PNG、WebP、GIF。

### 图片进入：一步插入

顶部上传、块菜单「上传图片」、粘贴图片文件、把操作系统图片文件拖入编辑器，四条入口共用同一套流程：

1. 捕获插入 / 替换目标与当前文档版本。
2. 内置最小技术检查（类型、空文件、扩展名）；宿主传了 `validateFile` 再询问宿主。
3. 浏览器实际解码检查。
4. 通过后直接按原文件插入为图片块并选中；不弹裁剪框、GIF 确认或预览确认，插入后不自动进入文字编辑。

多张图片按原顺序插入，整次操作合并为一步撤销。部分失败或拒绝时，在落点处给一句简短原因，其余图片照常插入；全部失败不改正文、不拆段、不插块、不建草稿。空段落或文末临时空段会被图片直接替代。

- **粘贴图片文件**：优先取 `clipboardData` 中的图片文件，忽略同一剪贴板里的 HTML `<img>`。文字块光标处会拆段，图片插在前后文字之间；有文字选区时替换选区并保留两侧；多块选区用图片替换所选块；代码块、表格单元格不破坏内容，图片插在该块之后；图片块、分割线聚焦时插在其后；空文档成为第一块；无有效目标时不会回退插到文末。只读或禁用时不生效。
- **拖入图片文件**：只接管操作系统图片文件。拖到编辑器上方时在最近块边界显示整行插入线（块上半区插前、下半区插后，首尾可落），不影响现有的块拖动排序。多文件保持顺序、一步撤销。
- **等待与失效**：粘贴或拖入等待时只在目标位置显示轻量「处理中」，不弹窗、不锁编辑器。取消、切换文档、目标被删除、只读或禁用、卸载、新操作会让旧结果静默失效，不显示过期错误。
- **更换图片**：选中图片后点「更换图片」。等待期间旧图保持可见和选中，取消、拒绝或失败都保留旧图；新图解码通过后原位替换，保留对齐、宽度、替代文本和位置，一步撤销恢复旧图，新图仍使用原文件。
- **GIF**：直接插入并保留动画，裁剪入口禁用并说明原因。
- **加载失败**：占位区保留原地址、替代文本和块位置，就地提供「重试」「更换图片」「移除图片」；重试不会改动文档或产生历史。

### 图片块内调整

点击图片才选中并显示局部工具条：替代文本、左 / 中 / 右对齐、宽度、裁剪、查看大图、更换、移除。

- **替代文本**：输入即时更新 `alt` 预览，连续输入合并为一步撤销；`Esc` 还原进入编辑前的值并回到图片块。
- **宽度**：拖图片边缘手柄调整（左对齐拖右侧、右对齐拖左侧、居中两侧对称），实时预览并显示百分比，范围 1–100 的整数，松手只提交一次；`Esc` 或 `pointercancel` 取消并恢复，无变化不提交也不产生历史。`100% / 75% / 50%` 预设保留，也可在宽度输入框输入精确百分比（如 `63%`，`Enter` 或失焦提交一次，`Esc` 取消）。不重新编码、不改图片 URL。
- **自然展示**：不再给图片固定 `max-height`，长图按宽度百分比和原始比例自然展示，不撑宽宿主。
- **继续写作**：焦点在图片块本身时按 `Enter`，下一块是可编辑块则进入其开头；下一块是图片 / 分割线或已到末尾，则在当前图片后创建临时空段落并聚焦。输入后成为普通段落；未输入就失焦或按 `Esc` 会消失，不改 `onChange`、不留空段、不产生历史。焦点在工具条输入框或按钮上时 `Enter` 只作用于控件。
- **查看大图**：工具条「查看大图」或双击图片打开全屏查看层。默认适合宽度，长图可在层内纵向滚动，可切原尺寸，支持缩小 / 放大、百分比显示与放大后平移。透明 PNG 显示棋盘格背景，GIF 播放动画。`Esc`、关闭按钮或点遮罩关闭；不改正文、不改历史、不改变宿主页面滚动方式，关闭后恢复打开前的滚动位置与焦点。

### 就地裁剪

点「裁剪图片」直接在图片上进入就地裁剪：

- 有原图草稿时显示原图，并恢复该草稿上次的构图；只有成品地址（如远程图片）时明确提示只能基于当前成品调整、已裁掉区域无法恢复。
- 支持拖动裁剪框、边缘和内部移动；裁剪条提供「取消」「重置为原图」「更多设置…」「应用裁剪」。`Enter` 应用，`Esc` 取消。
- 「更多设置…」打开现有裁剪弹窗，并与就地裁剪共享、同步同一份裁剪状态；关闭弹窗回到就地裁剪，不丢选区。
- 默认使用原图完整比例，不再强制 4:3，也不再用 0.25–4 截断长图（如 1080×12000 可按原比例显示和裁剪）；「重置为原图」回到完整原图与原始比例。
- 同一会话记住每个草稿上次的裁剪框、缩放、旋转和比例，再次裁剪时恢复。未修改直接应用是无操作（不编码、不建草稿、不改 `onChange`、不产生历史）。
- 从裁剪重置回完整原图并应用时直接使用 `originalFile` 字节，不重新编码。
- PNG 裁剪保留透明；JPEG / WebP 沿用格式与质量规则；GIF 不裁剪、保留动画。预览与最终输出分离：预览不会反复做全分辨率编码，只有应用时按原图分辨率输出；处理中显示加载并防止重复提交，取消、禁用或卸载后的迟到结果不会写回。
- 应用裁剪提交一次并生成新草稿通知宿主，保留 `originalFile`，一步撤销恢复旧图。

### 草稿与本地预览

插图、更换或应用裁剪后会拿到一份 `ImageDraft`：里面有原文件、处理后的数据，还有写进文档里的预览地址。要不要上传、什么时候上传、传到哪里，都和保存文档分开做。

```tsx
import { useCallback, useState } from 'react'
import { DocumentEditor, releaseImageDraft, type ImageDraft } from 'md-blockkit'
import 'md-blockkit/style.css'

export function App() {
  const [doc, setDoc] = useState('')
  const [drafts, setDrafts] = useState(() => new Map<string, ImageDraft>())

  const onImageDraftCreate = useCallback((draft: ImageDraft) => {
    setDrafts((current) => new Map(current).set(draft.previewUrl, draft))
    // 若要把文件存到自己的服务，在这里处理 draft.uploadBlob。
    // 不要和保存整篇文档捆在一起。
  }, [])

  const onImageDraftRelease = useCallback((previewUrl: string) => {
    setDrafts((current) => {
      const draft = current.get(previewUrl)
      if (draft) releaseImageDraft(draft)
      const next = new Map(current)
      next.delete(previewUrl)
      return next
    })
  }, [])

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

`imageDrafts` 用来记住本地图，方便重新裁剪。`onImageDraftRelease(previewUrl)` 的语义是「本编辑器实例不再引用这个 `previewUrl`」，**不是**替你删除文件或草稿数据；宿主收到通知后再决定是否调用 `releaseImageDraft(draft)` 回收 object URL。

引用集合覆盖：当前正文、全部撤销 / 重做历史快照、仍在显示的确认弹窗 / 查看器 / 进行中操作。因此复制图片后删掉其中一份不会释放；图片被删除但还能通过撤销恢复时不会释放；只有正文和历史都不可达时才会通知。同一个 `previewUrl` 在每次引用生命周期内只通知一次；如果之后又重新进入正文与历史，会开启新的生命周期，再次不可达时可再次通知。组件卸载时解除本实例剩余引用，每个 URL 各通知一次。编辑器自己创建的临时 object URL（裁剪源、旧版 GIF 预览等）由编辑器自行回收，不通知宿主；宿主传入 `imageDrafts` 的 `previewUrl` 不会由编辑器 `revoke`。

如果上传完成后希望文档里写成线上地址，再单独改对应的 `previewUrl`。这不是保存文档的一部分。

`ImageDraft`：

| 字段           | 说明                        |
| -------------- | --------------------------- |
| `id`           | 草稿 id                     |
| `originalFile` | 选中的原文件                |
| `uploadBlob`   | 裁完的静态图，或 GIF 原文件 |
| `previewUrl`   | 写进文档的本地预览地址      |
| `type`         | `'static'` 或 `'gif'`       |
| `alt`          | 可选                        |

### 宿主校验 `validateFile`

`validateFile` 是可选属性，覆盖上传、更换、粘贴、拖入和 Markdown 导入。编辑器不内置业务大小、数量、类型限制，也不内置上传服务。未传时保持默认行为。

```ts
type FileValidateRequest = {
  file: File
  purpose: 'image' | 'markdown'
  action: 'insert' | 'replace' | 'import'
}

type FileValidateDecision =
  | boolean
  | { allowed: boolean; reason?: string }

type ValidateFile = (
  request: FileValidateRequest,
) => FileValidateDecision | Promise<FileValidateDecision>
```

- 入参只含 `File`、用途和动作，不暴露内部 model、可变对象或上传状态机。
- 可以同步或异步返回；拒绝时可带一句原因，界面在目标位置显示纯文本原因，正文、旧图、选区、历史不变，不拆段、不插块、不建草稿。
- 抛错按本次操作失败处理，可重试。
- 异步校验期间切换文档、目标被删除、卸载、只读或禁用、新操作会使旧结果静默失效；Markdown 读取期间切换文档同理。
- Markdown 导入先检查扩展名，再询问 `validateFile`，然后 `file.text()` 读取与解析；确认覆盖时列出已知会移除的图片引用和会转换的 Wiki 链接 / callout。拒绝、读取失败或取消时保持原文与历史，不误发草稿释放。

示例：

```tsx
<DocumentEditor
  value={doc}
  onChange={setDoc}
  validateFile={async ({ file, purpose, action }) => {
    if (purpose === 'image' && file.size > 5 * 1024 * 1024) {
      return { allowed: false, reason: '图片不能超过 5 MB' }
    }
    if (purpose === 'markdown' && action === 'import') {
      return file.name.endsWith('.md')
    }
    return true
  }}
/>
```

### 默认图片流程与回退：`legacyImageFlow`

本版本默认启用上面的新图片流程（这是一项有意的默认行为变化）：上传 / 替换直接插入或原位替换、GIF 直接插入、允许粘贴图片文件、允许拖入图片文件，并在图片块内就地裁剪。

如果宿主需要旧流程，传入显式的 `legacyImageFlow` 即可恢复：

- 上传 / 替换先弹出裁剪弹窗（或 GIF 确认弹窗），确认后再写入正文；
- 粘贴图片文件被忽略 / 拒绝，拖入图片文件不接管；
- 选中图片工具条的裁剪按钮显示「重新裁剪」，GIF 不提供裁剪入口；
- 不改变 `legacyPaste` 的文本粘贴分流语义；两个开关相互独立。

`legacyImageFlow` 默认 `false`，不传时保持新流程。新的 Markdown 导入确认报告、`validateFile`、草稿释放语义在两种流程下都生效；编辑器不新增私有 Markdown 语法，图片宽度仍使用既有的 `style="width:N%"` 1–100 整数往返格式。

## 组件怎么用

编辑器不发网络请求。

### `<DocumentEditor />`

| Prop                  | Type                                         | Default      | Description                          |
| --------------------- | -------------------------------------------- | ------------ | ------------------------------------ |
| `readOnly`            | `boolean`                                    | `false`      | 只读                                 |
| `disabled`            | `boolean`                                    | `false`      | 禁用编辑和图片操作                   |
| `legacyPaste`         | `boolean`                                    | `false`      | 恢复旧版文本粘贴分流（整块插到当前块后） |
| `legacyImageFlow`     | `boolean`                                    | `false`      | 回退旧图片流程（上传/替换先弹裁剪、GIF 确认、拒绝粘贴图片、不支持拖入） |
| `placeholder`         | `string`                                     | `'输入正文'` | 空文档时的提示                       |
| `className`           | `string`                                     |              | 根节点 class                         |
| `colorSwatches`       | `{ text?: string[], background?: string[] }` | 见下         | 文字工具里的色板                     |
| `onSaveShortcut`      | `() => void`                                 |              | 按下`Ctrl+S` / `Cmd+S`               |
| `imageDrafts`         | `ReadonlyMap<string, ImageDraft>`            | `new Map()`  | 本地图片表，用`previewUrl` 当 key    |
| `onImageDraftCreate`  | `(draft: ImageDraft) => void`                |              | 新图片进入正文（插入、更换、应用裁剪）后 |
| `onImageDraftRelease` | `(previewUrl: string) => void`               |              | 本实例不再引用该 `previewUrl` 时（正文、历史与打开中的弹层/查看器都不可达） |
| `validateFile`        | `ValidateFile`                               |              | 可选宿主校验，覆盖上传、更换、粘贴、拖入、Markdown 导入 |

`onSaveShortcut` 只表示按下了保存快捷键，不会上传图片，也不会替页面写文件。

`colorSwatches` 决定文字工具里显示哪些颜色，不传时用内置色板（文字 10 色、背景 10 色）。色值须为 `#rgb` / `#rrggbb` / `#rrggbbaa` / `rgb()` / `hsl()` 之一，非法值会被丢弃：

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

净化器按颜色语法校验，不看色板，所以宿主此前存下的其他合法颜色不会被剥掉。`colorSwatches` 只影响工具栏选项。

### Helpers

```ts
createImageDraft(file: File, uploadBlob?: Blob, alt?: string): ImageDraft
getImageDraftUrl(draft: ImageDraft): string
releaseImageDraft(draft: ImageDraft): void
releaseAllImageDrafts(drafts: ImageDraft[]): void
```

表格支持 GFM。图片的对齐和宽度会写成 HTML：

```html
<p style="text-align:center"><img src="..." alt="..." style="width:80%" /></p>
```

行内支持加粗、斜体、下划线、删除线、链接，以及白名单内的文字色 / 背景色。

## 主题

引入 `md-blockkit/style.css` 后覆盖 CSS 变量。变量统一带 `--mbk-` 前缀，不会和宿主自己的 `--color-*` 撞名：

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

完整变量见 [`src/styles/variables.css`](./src/styles/variables.css)。

## 动效与滚动联动

编辑器内部动画用的 `gsap` 实例会一并导出，宿主直接用它做滚动联动，不必另装一份：

```tsx
import { gsap } from 'md-blockkit'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

gsap.to('.hero', {
  scrollTrigger: { trigger: '.hero', scrub: true },
  opacity: 0.2,
})
```

调 `gsap.ticker.fps()`、`gsap.globalTimeline.timeScale()` 等全局设置时，改的也是编辑器实际在跑的那份时钟。

## 快捷键

| Keys                                 | Action               |
| ------------------------------------ | -------------------- |
| `Ctrl+S`                             | `onSaveShortcut`     |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | 撤销 / 重做          |
| `Ctrl+B` / `I` / `U`                 | 加粗 / 斜体 / 下划线 |
| `Ctrl+Shift+X`                       | 删除线               |
| `Ctrl+K`                             | 链接                 |
| `Alt+↑` / `Alt+↓`                    | 移动当前块           |
| `Delete`                             | 删除已选中的块       |
| `Enter`                              | 按光标拆分块         |
| `Shift+Enter`                        | 块内换行             |
| `Tab` / `Shift+Tab`                  | 列表缩进或表格单元格 |
| `Esc`                                | 关闭浮层             |

编辑器内可打开快捷键抽屉查看完整列表。

## 开发

```bash
npm install
npm run dev        # playground
npm run test:run
npm run typecheck
npm run lint
npm run build      # 产出 dist/
```

`npm run build` 会先做类型检查，再走 `vite.lib.config.ts` 打库。产物首行带 `"use client"`，供 App Router 使用。

发布由 `prepublishOnly` 兜底：先跑全部测试，再构建，失败就不发。

### 目录约定

`src/` 按领域分层，依赖只能向下：

| 目录           | 职责                                            |
| -------------- | ----------------------------------------------- |
| `src/model`    | 块类型、工厂、命令、历史。无 React。            |
| `src/markdown` | Markdown ↔ 块。无 React 组件。                  |
| `src/html`     | HTML 净化、纯文本、行内 md↔html。               |
| `src/images`   | 图片草稿与裁剪弹层。                            |
| `src/editor`   | React 编辑器：会话、输入、画布、块 UI、工具条。 |
| `src/ui`       | 无业务的按钮 / 弹层 / Toast。                   |
| `src/styles`   | CSS 变量与代码高亮。                            |

公开 API 只从 `src/index.ts` 导出。测试在 `tests/`，按 `src` 领域分子目录，不与源码混放。

## 依赖

运行时用到的第三方库：

| 库                                                                                                                                                                                                                                                                                       | 用途                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| [React](https://react.dev/)                                                                                                                                                                                                                                                              | 界面。接入时需要自己安装 React |
| [unified](https://github.com/unifiedjs/unified) / [remark-parse](https://github.com/remarkjs/remark/tree/main/packages/remark-parse) / [remark-stringify](https://github.com/remarkjs/remark/tree/main/packages/remark-stringify) / [remark-gfm](https://github.com/remarkjs/remark-gfm) | Markdown 解析与序列化          |
| [DOMPurify](https://github.com/cure53/DOMPurify)                                                                                                                                                                                                                                         | 行内 HTML 净化                 |
| [react-easy-crop](https://github.com/ValentinH/react-easy-crop)                                                                                                                                                                                                                          | 图片裁剪                       |
| [@floating-ui/react-dom](https://github.com/floating-ui/floating-ui)                                                                                                                                                                                                                     | 工具条定位                     |
| [lucide-react](https://lucide.dev/)                                                                                                                                                                                                                                                      | 图标                           |
| [refractor](https://github.com/wooorm/refractor) / [hast-util-to-html](https://github.com/syntax-tree/hast-util-to-html)                                                                                                                                                                 | 代码块高亮，无全局状态         |
| [react-simple-code-editor](https://github.com/react-simple-code-editor/react-simple-code-editor)                                                                                                                                                                                         | 代码块编辑                     |
| [GSAP](https://github.com/greensock/GSAP) / [@gsap/react](https://github.com/greensock/react)                                                                                                                                                                                            | 弹层与提示动画，由宿主安装     |

开发构建另用 Vite、TypeScript、Vitest、ESLint、Prettier。

除 React 与 GSAP 外，上表依赖都会打进 `dist/index.js`。产物约 636 KB（gzip 175 KB），样式约 30 KB（gzip 5.7 KB）。

## 许可证

[MIT](./LICENSE)
