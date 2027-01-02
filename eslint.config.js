import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

// 分层方向：document ← selection ← toolbars/interactions ← layout ← 组合层（editor 根）。
// 扩展只能依赖内核，内核不得反向 import UI；规则同时覆盖 @/ 别名与相对路径。
const motionBoundaryMessage =
  'GSAP 与动效只能通过 src/motion 统一接入，组件内不要直接导入'
const motionPaths = [
  { name: 'gsap', message: motionBoundaryMessage },
  { name: '@gsap/react', message: motionBoundaryMessage },
]
const motionPatterns = [{ group: ['gsap/**'], message: motionBoundaryMessage }]
const gsapOnlyRestrict = [
  'error',
  {
    paths: motionPaths,
    patterns: motionPatterns,
  },
]
const restrict = (patterns, message) => [
  'error',
  {
    paths: motionPaths,
    patterns: [{ group: patterns, message }, ...motionPatterns],
  },
]

const sharedLayers = ['**/editor/**', '**/markdown/**', '**/images/**']

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/rules-of-hooks': 'error',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': gsapOnlyRestrict,
    },
  },
  {
    files: ['src/model/**/*.{ts,tsx}'],
    rules: {
      // 纯数据层：不得依赖 React 或任何 UI/编辑器层
      'no-restricted-imports': restrict(
        ['react', 'react-dom', '**/ui', '**/ui/**', ...sharedLayers],
        'model/ 只能依赖自身与 html/ 的数据辅助函数',
      ),
    },
  },
  {
    files: ['src/markdown/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          'react',
          'react-dom',
          '**/ui',
          '**/ui/**',
          '**/editor/**',
          '**/images/**',
        ],
        'markdown/ 不得依赖编辑器 UI 或图片资源',
      ),
    },
  },
  {
    files: ['src/html/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          'react',
          'react-dom',
          '**/ui',
          '**/ui/**',
          '**/editor/**',
          '**/model/**',
          '**/markdown/**',
          '**/images/**',
        ],
        'html/ 只能依赖自身',
      ),
    },
  },
  {
    files: ['src/images/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        ['**/editor/**', '**/markdown/**', '**/model/**'],
        'images/ 不决定文档结构，不得依赖编辑器或模型',
      ),
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          '**/editor/**',
          '**/model/**',
          '**/markdown/**',
          '**/images/**',
          '**/html/**',
        ],
        'ui/ 是无文档语义的通用控件',
      ),
    },
  },
  {
    files: ['src/editor/document/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          '**/toolbars/**',
          '**/interactions/**',
          '**/layout/**',
          '**/blocks/**',
          '**/selection/**',
          '**/useBlockEditorModel',
          '**/DocumentEditor',
          '**/colorSwatches',
        ],
        'document/ 只处理文档状态与命令，不依赖 UI、菜单或焦点',
      ),
    },
  },
  {
    files: ['src/editor/selection/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          '**/toolbars/**',
          '**/interactions/**',
          '**/layout/**',
          '**/blocks/**',
          '**/useBlockEditorModel',
          '**/DocumentEditor',
        ],
        'selection/ 不得依赖工具栏、事件与渲染层',
      ),
    },
  },
  {
    files: ['src/editor/interactions/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          '**/toolbars/**',
          '**/layout/**',
          '**/blocks/**',
          '**/document/**',
          '**/DocumentEditor',
        ],
        'interactions/ 不得依赖工具栏、渲染层或文档状态实现',
      ),
    },
  },
  {
    files: ['src/editor/toolbars/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        ['**/layout/**', '**/blocks/**', '**/document/**', '**/DocumentEditor'],
        'toolbars/ 只能依赖模型、选区与交互契约',
      ),
    },
  },
  {
    files: ['src/editor/layout/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        ['**/document/**', '**/DocumentEditor'],
        'layout/ 只负责渲染与定位，不直接操作文档实现',
      ),
    },
  },
  {
    files: ['src/editor/blocks/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(
        [
          '**/layout/**',
          '**/toolbars/**',
          '**/document/**',
          '**/useBlockEditorModel',
          '**/DocumentEditor',
        ],
        'blocks/ 是叶子实现，不得依赖外壳、工具栏或文档状态',
      ),
    },
  },
  {
    files: ['src/motion/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
)
