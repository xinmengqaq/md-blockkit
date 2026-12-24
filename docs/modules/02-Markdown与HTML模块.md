# Markdown 与 HTML 模块

> 代码入口：`src/markdown/`、`src/html/`
> 定位：Markdown 字符串、块模型、安全 HTML 与导出片段之间的双向转换；不依赖编辑器组件、菜单或宿主上传策略。

## 1. 文件与职责

| 文件 | 职责 |
| --------------------------------- | --------------------------------------------------------------------------- |
| `markdown/ast.ts` | remark AST 的最小节点类型 |
| `markdown/parseMarkdown.ts` | Markdown → `EditorBlock[]`，含 `<details>` 预扫描与错误回退 |
| `markdown/astToBlocks.ts` | 单个 mdast 节点到块的转换、HTML 表格与对齐图片解析 |
| `markdown/serializeMarkdown.ts` | 块 → Markdown / HTML 片段 |
| `markdown/imageHtml.ts` | 对齐/宽度图片的 DOMPurify 受限解析与序列化 |
| `markdown/inlineToHtml.ts` | 行内 mdast 节点到 HTML、安全 `<span>/<u>` 包装、纯文本提取 |
| `markdown/markdownImport.ts` | 导入前文本归一化、报告采集、文件读取 |
| `markdown/sanitizeHtml.ts` | 对外别名导出 `sanitizeAuthorHtml as sanitizeEditorHtml` |
| `html/authorHtml.ts` | DOMPurify 白名单、样式属性/值校验、文本/背景色白名单 |
| `html/inlineMarkdown.ts` | HTML 行内节点 → Markdown 文本，可选字面文本编码钩子 |
| `html/plainText.ts` | HTML 文本转义、纯文本转内联 HTML（换行转 `<br>`）与 HTML → 纯文本 |
| `html/syntaxHighlight.ts`         | 静态语言元数据、语言名归一化、按需加载调度、高亮缓存与订阅                  |
| `html/highlightEngine.ts`         | 惰性加载的 refractor/core 与 hast-util-to-html 引擎，按语言动态导入语法模块 |
| `src/styles/syntax-highlight.css` | 代码 token 作用域样式（挂载在 `.block-editor__code` 下） |

## 2. Markdown 解析流程

`parseMarkdownToBlocks(markdown)`：

1. `markdown.trim()` 为空则返回空数组（上层 `ensureNonEmptyDocument` 会补一个空段落）。
2. `parseMarkdownWithDetails` 先扫描顶层 `<details ...>...</details>` 片段：
   - 用 `maskFencedCode` 把围栏代码块内容替换为空格，避免把代码中的 `<details>` 当结构。
   - 用栈匹配平衡的 `<details>`/`</details>`；只把最外层完整片段作为块，内部嵌套由递归解析处理。
   - 每个片段：
     - 识别开始标签中的 `open` 属性（`open`、`open="..."`、`open=...`、`open/>` 等写法匹配正则 `\sopen(?=\s|=|>|/)`），写入 `open: true`。
     - 提取 `<summary ...>...</summary>`，摘要内容经 `sanitizeInlineAuthorHtml` 后作为 `summaryHtml`；摘要标记从内部 Markdown 中移除。
     - 剩余内部 Markdown 递归走 `parseMarkdownWithDetails`，无内容时补一个空段落。
3. 非详情片段使用 `unified().use(remarkParse).use(remarkGfm)` 解析，根节点 children 逐个经 `nodeToBlocks` 展平。
4. 任一步抛错时回退为单个段落，内容为转义后的原始 Markdown HTML（`<`、`>`、`&`、`"` 转义）。

### 节点映射（`astToBlocks.ts`）

| mdast 节点 | 块结果 |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heading` | 标题块，`depth` 截断到 1–4，行内节点转 HTML |
| `paragraph` | 若仅含单个 `image` 节点则生成图片块（左对齐、宽度 100）；否则段落块 |
| `blockquote` | 引用块：段落子节点转行内 HTML，其他节点取纯文本转义，以 `<br>` 连接 |
| `list` | 转列表项数组；任务项（`checked !== undefined`）与普通项在分组边界拆成多个列表块；嵌套列表 `indent` 递增并截断到 2；有序/无序按 `node.ordered` 决定 |
| `code` | 代码块，保留 `language = node.lang` 与原始 `code` |
| `thematicBreak` | 分割线 |
| `table` | GFM 表格：`hasHeader: true`，列宽数组为空字符串，单元格 `rowspan/colspan = 1`，对齐读取 `node.align` |
| `html` | 依次尝试：HTML 表格 → 对齐图片 HTML → 段落块（内容经 `sanitizeAuthorHtml`）；`html` 非块级内容会保留为富文本段落 |
| 其他 | 段落块，内容为转义后的节点文本 |

HTML 表格解析（`tableFromHtml`）读取 `<col>` 的 `style.width`、`<tr>` 下 `th/td` 的 `innerHTML`、`rowspan`/`colspan` 与 `style` 中的 `text-align`；`hasHeader` 由是否存在 `<thead>` 决定。

## 3. 序列化

### 3.1 Markdown（`serializeBlocksToMarkdown`）

块之间用空行连接，最后 `.trim()`：

- `paragraph`：`inlineHtmlToMarkdown(html)`。
- `heading`：`#` × level + 空格 + 行内转换结果。
- `quote`：行内转换结果按换行逐行加 `> ` 前缀。
- 列表：逐项输出（缩进为 `'  '.repeat(indent)`）：
  - 无序：`- `；任务：`- [x] ` / `- [ ] `；有序：按项序号 `${index + 1}.`。
  - 项内容经行内转换。
- `code`：三反引号 + 可选语言 + 换行 + 原文 + 换行 + 三反引号。
- `image`：当 `align === 'left'` 且 `(width ?? 100) === 100` 时输出 `![alt](url)`；否则输出 `<p style="text-align:..."><img ...></p>`（宽度非 100 时带 `style="width:N%"`）。
- `table`：仅当所有行/单元格 `rowspan === 1`、`colspan === 1` 且 `columnWidths` 全为空时输出 GFM 表格；否则输出经 `sanitizeAuthorHtml` 的 HTML 表格（含 `<colgroup>`/`<thead>`/`<tbody>`/rowspan/colspan/text-align）。
  - GFM 表格中 `|` 转义为 `\|`；表头由 `hasHeader` 决定，对齐标记由首行单元格的 `align` 决定（`---`/`:---:`/`---:`）。
- `details`：`<details[ open]>\n<summary>{sanitizedInlineSummary}</summary>`，有内部内容时空一行后接内部 Markdown，最后 `\n</details>`；内部内容递归序列化。
- `divider`：`---`。

### 3.2 HTML 片段（`serializeBlocksToHtml`）

用于剪贴板等场景：段落 `<p>`、标题 `<hN>`、引用 `<blockquote>`、列表 `<ul>/<ol>`（任务列表项含 disabled checkbox）、代码 `<pre><code class="language-...">`、图片对齐 HTML、表格 HTML、详情 `<details>`、分割线 `<hr>`；块之间不额外换行。

### 3.3 行内 HTML → Markdown（`html/inlineMarkdown.ts`）

- `inlineHtmlNodeToMarkdown(node, options?)` 支持 `InlineMarkdownOptions { encodeLiteralText?: (value: string) => string }`，递归传递到子节点；提供该钩子时文本节点先经它编码，避免剪贴板 HTML 的字面文字被后续 Markdown 解析当作语法或自动链接。
- `strong`/`b` → `**...**`；`em`/`i` → `*...*`；`u` → `<u>...</u>`；`s`/`del` → `~~...~~`；`code` → 单反引号（提供 `encodeLiteralText` 时直接使用 `node.textContent`，否则使用子内容递归拼接）；`a` → `[text](href)`（`safeLink` 校验并转义目标地址）；`br` → 两空格 + 换行。
- `span` 与 `div` 原样输出 `sanitizeAuthorHtml(node.outerHTML)`，以保留颜色/背景/提示框等受限样式。
- 其他标签递归输出子内容。
- `inlineHtmlToMarkdown(html)` 对 `DOMParser` 解析出的 body 子节点逐个调用不带选项的 `inlineHtmlNodeToMarkdown`。

### 3.4 纯文本辅助（`html/plainText.ts`）

- `escapeHtml(value)` 转义 `&`、`<`、`>`、`"`。
- `plainTextToInlineHtml(text)` 先把 `\r\n?` 归一化为 `\n`，再按换行拆段、逐段 `escapeHtml` 并用 `<br>` 连接；被剪贴板粘贴、右键粘贴与 `insertText` 共用。
- `getPlainTextFromHtml(html)` 用 `DOMParser` 解析后返回 `body.textContent ?? ''`。

## 4. 图片 HTML 往返（`markdown/imageHtml.ts`）

- 使用独立 DOMPurify 配置：只允许 `<p>`/`<img>`，属性 `style`/`src`/`alt`，URI 允许常见协议、`data:image/` 与 `blob:`（裁剪上传在宿主托管期间使用 blob 地址，必须能往返）。
- 解析要求 body 只有一个 `<p>` 且内部只有一个 `<img>`；否则返回 `null`。
- `text-align` 缺省或无法识别时回读为 `left`；宽度只接受 1–100 的整数百分比，否则回 100。
- 序列化会转义 URL/alt 属性值，再经同一净化配置输出。

## 5. 导入归一化与报告（`markdown/markdownImport.ts`）

### 5.1 归一化

`normalizeMarkdownSource` 用 `remarkParse + remarkGfm + remarkStringify({ bullet: '-', fences: true })` 解析并重新输出：

- 移除所有 `image` 与 `imageReference` 节点。
- 移除仅被图片引用、且没有被普通链接引用的 `definition`。
- 文本节点中：
  - `![[...]]` 观察式图片嵌入移除（记入 `removedImages`）。
  - `[[target|alias]]` 转为 `alias`（无别名时转 `target`），记入 `wikiLinks`。
- `blockquote` 首段若以 `[!type][+-]?` 开头，转为普通引用：首段文本改为 `标签：标题` 或 `标签`（`calloutLabels` 映射常见类型，未知类型保留小写 type），其余子节点保留；首行记入 `callouts`。
- 移除归一化后变空的段落。
- 报告内列表去重、保持首次出现顺序。

导出：

- `normalizeMarkdownImport(markdown)`：不采集报告的归一化结果。
- `analyzeMarkdownImport(markdown)`：剥离 UTF-8 BOM 后采集 `MarkdownImportReport { removedImages, wikiLinks, callouts }`。
- `readMarkdownFileWithReport(file)`：`file.text()` 失败抛读取错误文案；随后归一化（再次剥离 BOM）并返回 `{ content, report }`；归一化抛错或结果为空时抛 `emptyError`。

## 6. HTML 净化（`html/authorHtml.ts`）

### 6.1 允许范围

- 块级/通用白名单标签：`span`、`u`、`p`、`div`、`b`、`strong`、`em`、`i`、`s`、`del`、`code`、`br`、`img`、`table`、`thead`、`tbody`、`tr`、`th`、`td`、`colgroup`、`col`。
- 行内白名单（`sanitizeInlineAuthorHtml`，用于详情摘要等）：`span`、`b`、`strong`、`em`、`i`、`u`、`s`、`del`、`code`、`br`。
- 允许属性：`style`、`rowspan`、`colspan`、`src`、`alt`；DOMPurify 额外禁止 `script/style/iframe/object/embed/video/audio`。
- `rowspan`/`colspan` 必须是 1–100 整数，否则移除属性。

### 6.2 样式白名单

`style` 按声明逐条解析并转小写，只保留：

| 属性 | 取值规则 |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `color`、`background-color`、`background` | `isSafeColor`：`#rgb/#rgba/#rrggbb/#rrggbbaa` 或 `rgb()/rgba()/hsl()/hsla()` 语法 |
| `text-align` | `left`/`center`/`right` |
| `width` | `1–9999px` 或 `1–100%` |
| `padding` | 1–4 段长度，每段 `0` 或正数 `px/em/rem/%`，最大值 48 |
| `border-radius` | 同长度规则，最大值 64 |
| `font-weight` | `normal`/`bold`/`bolder`/`lighter` 或 100–900 |
| `border-left` | `宽度 线型 颜色`，宽度最大 24，线型 `solid/dashed/dotted/double`，颜色走 `isSafeColor` |

属性名或值中出现 `url(`、`expression(`、`var(`、`javascript:`、`@import`、`behavior:`、`-moz-binding` 时该声明被丢弃。

- 颜色按语法校验而非固定色板，因此宿主通过 `colorSwatches` 自定义的合法颜色不会被净化器剥掉；内置色板 `allowedTextColors`/`allowedBackgroundColors` 各有 10 个，供默认 UI 使用。

## 7. 行内 MD → HTML 与代码高亮

### 7.1 `inlineNodesToHtml`

- 文本转义；`strong`/`emphasis`/`delete`/`inlineCode`/`link`/`break` 等生成对应 HTML；`html` 节点经 `sanitizeAuthorHtml`。
- 对成对的原始 `<span>`/`<u>` 开闭标签进行配对识别，把中间节点递归渲染后放入经 `sanitizeAuthorHtml` 校验的开闭包装内，以保留作者 HTML 样式包裹。

### 7.2 `html/syntaxHighlight.ts` 与 `html/highlightEngine.ts`

- `syntaxHighlight.ts` 维护静态语言元数据与同步查询，不在模块顶层导入 refractor；`highlightEngine.ts` 是惰性 chunk，包含 `refractor/core` 与 `hast-util-to-html`，并列出各语言的动态 import loader。
- 支持集合为 refractor common 预设语言及其依赖（`clike`、`markup-templating` 等）加 `jsx`、`tsx`、`powershell`，`supportedCodeLanguages` 共 39 个规范名；`plain/plaintext/text/txt` 作为纯文本别名保留在归一路径中。
- 历史别名：`golang → go`、`htm → markup`、`ps1 → powershell`、`zsh → bash`。规范名映射：`html/xml → markup`、`js → javascript`、`ts → typescript`、`md → markdown`、`py → python`、`sh/shell → bash`、`yml → yaml`，并保留 language alias 组（含 `ino`、`cs/dotnet`、`kt/kts`、`svg/mathml/ssml/atom/rss`、`webmanifest`、`objc`、`rb` 等）。
- `normalizeCodeLanguage` 基于静态映射同步归一化，未知语言返回 `undefined`；`highlightCode(code, language)` 保持同步纯函数：引擎和语言已加载时返回高亮 HTML，未加载/不支持/失败时返回转义纯文本。
- `ensureCodeLanguage` 按需加载 `code-highlight` 引擎与对应语言模块并调用 `refractor.register(syntax)`；加载按语言去重并缓存，失败记录可重试，通过订阅通知消费方重新渲染。
- `CodeBlock` 用 `useSyncExternalStore` 订阅语言加载 revision；渲染使用 `highlightCodeForRevision(code, language, revision)`，服务端快照 revision 恒为 0（输出转义文本），客户端加载完成后再显示高亮；未知语言或加载失败回退转义纯文本。
- 不新增语言时不需要改 CSS token 规则；token 颜色样式在 `src/styles/syntax-highlight.css`，全部选择器限定在 `.block-editor__code` 下。

## 8. 边界与约束

- 模块顶层不访问 `document`/`window`；所有 `DOMParser`、`document.createElement` 调用都在函数或 React 生命周期内执行，保证 SSR 导入安全。
- `vite.lib.config.ts` 将 `decode-named-character-reference` 的 browser 入口指向纯数据实现，避免其在模块顶层执行 `document.createElement`。
- Markdown 解析/序列化不包含私有语法；图片对齐/宽度沿用 HTML `<p style>` + `<img style>`，详情使用标准 `<details>/<summary>`。
- 提示框依靠安全的 `div` + 受限样式往返，不是独立块类型。
- 文本块内容存储为 HTML（而非 Markdown），序列化时才转换为 Markdown；因此行内格式往返依赖 `inlineHtmlToMarkdown` 的标签映射。

## 9. 验证入口

- `tests/markdown/parseMarkdown.test.ts`、`serializeMarkdown.test.ts`、`details.test.tsx`、`callout.test.tsx`
- `tests/markdown/markdownImport.test.tsx`、`markdownImportReport.test.ts`
- `tests/markdown/sanitizeHtml.test.ts`
- `tests/html/syntaxHighlight.test.ts`
- `tests/editor/code-block-ssr.test.tsx`（服务端快照与 hydration）
- `tests/editor/image.test.tsx`（图片宽度/对齐往返）
- `tests/editor/table.test.tsx`（简单 GFM 与复杂 HTML 表格往返）
- `tests/editor/clipboard.test.tsx`（HTML 剪贴板字面文本编码/还原与行内转换）
