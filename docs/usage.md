# Usage

`workbench-kit` is intended to be consumed as a git-managed source dependency. The recommended setup is to add this repository to each application as a submodule and reference the aggregate Vue package with a `file:` dependency.

## Add As Submodule

From the application repository root:

```bash
git submodule add https://github.com/wbbb0/workbench-kit.git vendor/workbench-kit
git submodule update --init --recursive
```

## Add Package Dependencies

When the application manifest and `vendor/` share a directory, add the following to the application `package.json`. Run npm from that directory.

```json
{
  "private": true,
  "workspaces": ["vendor/workbench-kit/packages/vue-workbench"],
  "dependencies": {
    "@workbench-kit/vue": "file:vendor/workbench-kit/packages/vue",
    "@workbench-kit/schema": "file:vendor/workbench-kit/packages/schema",
    "@lucide/vue": "^1.87.0",
    "vue": "^3.5.0"
  }
}
```

The aggregate entry imports source from the sibling workbench, resource-editor and file-workspace packages. The workspace links the workbench package by name and installs its runtime dependencies and Markdown types. The local schema package satisfies the aggregate entry’s schema peer. Keep the submodule’s `packages/` tree together.

Run `npm install` to create the application's lockfile. On subsequent clean checkouts, initialize the submodule and run `npm ci` at the application root. For a frontend in `webui/`, place the submodule under `webui/vendor/` to keep the same manifest and source layout.

## 容器顶部常驻提示

`WorkbenchPinnedNotice` **仅用于需要持续醒目、固定在局部容器顶部的警告或重要状态**。例如只读模式、配置缺项持续影响当前结果。由页面根据状态决定是否显示，条件解除时移除。运行时异常、保存成功和单次操作失败等即时反馈优先使用 `useWorkbenchToasts().push({ type, message })`。需要重试时可在受影响的区域保留操作。不要把每次报错累积成置顶条。

从 `@workbench-kit/vue` 导入组件。将提示放在标题和标签之后、可滚动内容之前。若放在滚动容器内，应位于其内容起始处，随该容器吸顶。`level` 支持 `info`、`success`、`warning`（默认）、`error`，共用 toast 的主题配色和图标。默认插槽放简短状态，`actions` 放相关操作。组件以 `role="status"` 温和通知变更，建议传入可辨识的 `aria-label`。不设超时或全局队列。

```vue
<section class="flex h-full min-h-0 flex-col">
  <WorkbenchPinnedNotice v-if="readOnly" aria-label="编辑状态">
    当前为只读模式
    <template #actions>
      <WorkbenchButton size="sm" @click="showDetails">查看详情</WorkbenchButton>
    </template>
  </WorkbenchPinnedNotice>
  <main class="min-h-0 flex-1 overflow-auto"><slot /></main>
</section>
```

## 数据展示组件

从 `@workbench-kit/vue` 导入以下组件。宿主负责获取数据，以及决定筛选、排序和选中状态。

- `WorkbenchChart` 使用 `kind` 选择 `grouped-bar`、`stacked-bar` 或 `line`，通过 `series` 声明序列，通过 `points` 提供有序分类点。点的 `values` 以序列键索引，缺失值在提示中显示为「—」，折线在缺失处断开。`selected-key` 对应点的 `key`，点击或键盘激活会发出 `select-point`。方向键、Home 和 End 可以在图内移动焦点。`format-value` 收到值、序列及可选的点，坐标轴调用不带点。`series[].color` 可传 CSS 颜色或主题变量。只有实际显示有数据的图表时才加载绘图运行库，覆盖默认插槽可以直接提供自定义内容。
- `WorkbenchDateRange` 的 `v-model` 使用形如 `{ start: '2026-01-01', end: '2026-01-07' }` 的闭区间日期。`presets` 注入已计算的区间，`min` 和 `max` 控制可选日期。应用自定义范围时一次提交起止日期，时区与查询边界由宿主处理。
- `WorkbenchMetric` 展示指标标签、值和可选说明。`value` 插槽可以多行展示值，`detail` 插槽可放置链接或操作。原有 `WorkbenchStartMetric` 继续使用相同属性。
- `WorkbenchValueBar` 接收 `value` 与 `max`，可通过 `label` 展示已格式化的值。`null` 表示缺少样本。
- `WorkbenchDataTable` 的可选列属性 `sortable` 展示排序控件，通过 `v-model:sort` 接收 `{ key, direction }`。通过 `hideWhenNarrow` 省去窄容器中的列，阈值默认 `600` 像素，可经 `narrow-breakpoint` 调整。`WorkbenchCursorPager` 展示 `has-previous`、`has-next`、`page-label` 和 `loading` 对应的分页控件，并发出 `previous` 或 `next`。宿主保留分页游标和已加载数据。

## 日期与条件筛选

`WorkbenchDateRange` 可额外传入 `v-model:selection`，显式区分 `{ kind: "preset", key }` 与 `{ kind: "custom", start, end }`。该模式只提交 `update:selection`，仍传入的 `model-value` 为自定义草稿提供起止日期。预设 `value: null` 表示无界，业务查询由宿主解释。未传 `selection` 时继续按闭区间匹配，禁用无界选项。`createDateRangePresets({ today, presets: ["today", "yesterday", "7d", "30d", "month", "all"] })` 按传入的日历日期和顺序生成常用选项。

`WorkbenchFilterBar` 受控显示 `fields` 与 `filters`。两者用唯一的字符串 `key` 关联。每个生效条件提供 `value` 和 `label`，没有对应字段的条件只能移除。可单独用 `WorkbenchFilterChip` 提供编辑和移除两处操作。

```vue
<WorkbenchFilterBar
  :fields="fields"
  :filters="filters"
  @change="setFilter"
  @remove="removeFilter"
  @clear="clearAdditional"
>
  <template #leading><slot name="date" /></template>
  <template #trailing><slot name="summary" /></template>
</WorkbenchFilterBar>
```

- 字段声明 `{ key, label, options }` 或 `{ key, label, loadOptions }`，可启用 `searchable`。配置 `pinnedLabel` 的字段常驻，并可独立恢复空值。宿主处理 `change(key, option)`、`remove(key)` 和 `clear()`，清除附加条件时保留常驻字段。
- `WorkbenchOptionPicker` 使用字符串单选或字符串数组多选。选项需有唯一的 `value` 和展示用的 `label`，可带 `description`、`group`、`icon`、`disabled`。可用 `#option="{ option, selected }"` 定制内容。跨页或搜索时可通过 `selectedOptions` 提供已选项的独立显示信息。
- `loadOptions({ query, cursor, signal })` 返回包含 `items` 和可选 `nextCursor` 的 Promise。加载器应传递取消信号。内部的 `useOptionSource` 会丢弃过期回执，按值去重，允许重试失败页，空页带游标时仍可续查。单独使用 `WorkbenchSearchInput` 时，`v-model` 跟随输入，`search` 默认防抖 300 毫秒，回车立即提交，清空时发出空查询。
- `WorkbenchPopover` 通过 `v-if` 挂载，传入 `anchor` 元素和 `label`，监听 `close` 卸载。浮层按可视区域定位，支持外部关闭、Esc 和锚点焦点恢复。
- `useCursorPagination(() => scopeKey)` 提供 `cursor`、`page`、`hasPrevious` 及 `next(cursor)`、`previous()`、`reset()`。范围键需包含影响游标的筛选和排序，排除当前游标本身，范围变化同步回到第一页。

## Styles And Themes

The kit declares its CSS layer order in both its global styles and its layered component styles. Nuxt SSR consumers can use the CSS imports below without adding a layer declaration to their app head.


Import one built-in theme palette first, then Tailwind CSS and the aggregate workbench stylesheet:

```css
@import "@workbench-kit/vue/theme/neutral.css";
@import "tailwindcss";
@import "@workbench-kit/vue/style.css";
```

Available built-in palettes (both include light/dark modes with automatic `@media (prefers-color-scheme: dark)` fallback and `color-scheme` support):

- `@workbench-kit/vue/theme/neutral.css` — modern neutral graphite/white surfaces suited for general apps and custom brand accents.
- `@workbench-kit/vue/theme/midnight.css` — slate-navy dark surfaces and cool gray light surfaces extracted from the original llm-onebot WebUI.

### Customizing The Accent Color

`@workbench-kit/vue/style.css` automatically derives `--accent-hover`, `--accent-active`, `--border-focus`, `--text-accent`, `--surface-accent`, `--surface-selected`, `--surface-selected-muted`, and native control `accent-color` from `--accent`. Most applications only need to set a single color in their stylesheet:

```css
:root {
  --accent: #7c3aed;
}
```

If light and dark modes need different accent shades, override `--accent-light` and `--accent-dark` instead (palettes fall back to `--accent: var(--accent-light, ...)` / `var(--accent-dark, ...)`):

```css
:root {
  --accent-light: #6d28d9;
  --accent-dark: #a78bfa;
}
```

### Automatic Light/Dark Mode And Optional Runtime Switching

Without any JavaScript, importing a theme palette + `@workbench-kit/vue/style.css` respects the browser `prefers-color-scheme` preference cleanly with no light-mode flash.

To enable system tracking plus runtime light/dark or palette switching in JavaScript, call `initWorkbenchTheme()` at app startup (and optionally read or control it via `useWorkbenchTheme()`):

```ts
import { initWorkbenchTheme } from "@workbench-kit/vue";

const theme = initWorkbenchTheme({
  mode: "system",
  storageKey: "app-theme-mode",
});
import.meta.hot?.dispose(theme.stop);
```

If an app wants static palette selection at build time, import only the desired theme CSS file. If runtime palette switching is needed, import both theme files and call `theme.setPalette("neutral" | "midnight")` (matching `html[data-palette="..."]`).

### Tailwind Source And Semantic Contract

`@workbench-kit/vue/style.css` includes Tailwind `@source` directives for all workbench-kit Vue packages and defines `@theme inline` utility mappings (`bg-surface-*`, `border-border-*`, `text-text-*`, `text-accent`) plus component classes such as `.btn-{primary,secondary,ghost,success,warning,danger,info}`. Note that terminal (xterm) and code syntax highlighting colors stay in the consuming app rather than the workbench theme contract. If a custom build pipeline does not process imported `@source` directives, declare the fallback source path manually:

```css
@source "../../../vendor/workbench-kit/packages";
```

Adjust the relative path to match the app stylesheet location.

## Page Shell And Scrolling

The aggregate style entry intentionally makes the application root a fixed-height workbench surface:

```css
html,
body,
#app,
#__nuxt {
  height: 100%;
  overflow: hidden;
}
```

Do not rely on document/body scrolling after importing `@workbench-kit/vue/style.css`. The consuming app must provide the scroll container.

For a regular Nuxt admin app, prefer `WorkbenchPageRoot`. It provides the app-height shell, internal scroll container, and the workbench runtime hosts needed by toast/menu/window composables:

```vue
<script setup lang="ts">
import { WorkbenchPageRoot } from "@workbench-kit/vue";
</script>

<template>
  <WorkbenchPageRoot title="Auth Server">
    <NuxtPage />

    <template #actions>
      <NuxtLink to="/settings/security">Security</NuxtLink>
      <NuxtLink to="/account">Account</NuxtLink>
    </template>
  </WorkbenchPageRoot>
</template>
```

If the page uses `WorkbenchRoot`, the root shell already owns the workbench-sized viewport and its internal areas own scrolling.

## Choosing A Layout API

Use the lightest workbench component that matches the application shape:

- Use `WorkbenchRoot` for full workbench-style apps that need activity navigation, workbench areas, topbar menus, statusbar items, and multi-window behavior. Mizune-core is the reference shape for this root. By default (`hideEmptyTopbar: true`), `WorkbenchRoot` and `WorkbenchShell` hide the desktop topbar when `topbarMenus` is empty; pass `:hide-empty-topbar="false"` to keep an empty desktop topbar.
- Use `WorkbenchPageRoot` for ordinary route-based admin pages that still need runtime services such as `useWorkbenchWindows()` or toasts.
- Use `WorkbenchRuntimeRoot` directly only when building another shell wrapper inside `workbench-kit`.
- Use `WorkbenchCompactPage`, `WorkbenchCardStack`, `WorkbenchFeatureCard`, `WorkbenchCard`, and primitives inside a root. `WorkbenchCompactPage` is a visual layout helper, not a runtime provider.
- Keep product-specific routing, API calls, permissions, and stores in the consuming application.

## Workbench Mobile Areas

`defineWorkbenchView()` uses `primarySidebar` as the default mobile root area. On desktop, the sidebar and `mainArea` remain visible together. On mobile, the sidebar becomes the first-level page and `mainArea` opens as a second-level page with built-in back and browser-history behavior.

When a view has no `primarySidebar`, `mainArea` becomes the first-level mobile page. Mobile page headers are generated from the active view title; statusbar items remain available from the mobile workbench menu. `mobileHeader` is not part of the view contract.

Selections emitted by `WorkbenchListItem` and non-collapsible `TreeNodeShell` instances inside that default root sidebar open `mainArea` automatically. The consuming application still handles the original selection event to update its own state, but it does not need to call `useWorkbenchNavigation().showArea("mainArea")` for ordinary sidebar selections.

Keep explicit navigation calls for programmatic flows such as creating an item, or for non-default targets such as opening `secondarySidebar`. Views that override `layout.mobile.rootArea` do not receive the default `primarySidebar` selection navigation.

`WorkbenchRoot` detects the mobile viewport internally with `matchMedia("(max-width: 767px)")`; do not pass an `isMobile` prop. Applications that need a different policy can register a detector before mounting a workbench root:

```ts
import { watch } from "vue";
import { configureWorkbenchViewportDetector } from "@workbench-kit/vue";

configureWorkbenchViewportDetector({
  isMobile: () => customResponsiveStore.compact,
  subscribe: (listener) => watch(() => customResponsiveStore.compact, listener)
});
```

## Responsive Split Panes

Use `ResponsiveSplitPane` for the common two-pane shape. Its default compact behavior is a tab strip. Control the selected pane when a list selection should reveal its detail pane:

```vue
<script setup lang="ts">
import { ref } from "vue";
import { ResponsiveSplitPane } from "@workbench-kit/vue";

const activePaneId = ref<"primary" | "secondary">("primary");

function selectItem() {
  activePaneId.value = "secondary";
}
</script>

<template>
  <ResponsiveSplitPane
    v-model:active-pane-id="activePaneId"
    primary-title="Items"
    secondary-title="Details"
  >
    <template #primary>...</template>
    <template #secondary>...</template>
  </ResponsiveSplitPane>
</template>
```

Use `ResponsiveSplitPaneGroup` when a screen has more than two panes. Pane ids are stable slot and persistence identities. Higher size priority receives new space earlier and is compressed later; directional priorities can override that default:

```vue
<ResponsiveSplitPaneGroup
  v-model:active-pane-id="activePaneId"
  storage-key="project.workspace"
  :panes="[
    { id: 'files', label: 'Files', defaultSize: 280, minSize: 220, maxSize: 420, sizePriority: 20 },
    { id: 'editor', label: 'Editor', minSize: 360, sizePriority: 100, grow: 1 },
    { id: 'details', label: 'Details', defaultSize: 320, minSize: 240, maxSize: 480, sizePriority: 40 }
  ]"
>
  <template #files>...</template>
  <template #editor>...</template>
  <template #details>...</template>
</ResponsiveSplitPaneGroup>
```

Pane fields:

| Field | Meaning |
| --- | --- |
| `id` | Stable slot, active-pane, and persisted-size identity. It must be unique and non-empty. |
| `label` | Visible compact-tab name and fallback separator name. |
| `title` | Optional tab tooltip and preferred separator name. |
| `tabDisabled` | Prevents this pane from becoming the active compact tab. The pane remains visible in desktop and stacked layouts. |
| `defaultSize` | Initial preferred size in pixels on the normal layout axis. |
| `defaultCompactSize` | Initial preferred size for vertical stacked compact layout; falls back to `defaultSize`. |
| `minSize` / `maxSize` | Hard pane constraints in pixels. |
| `sizePriority` | Shared grow/shrink priority when a directional override is absent. |
| `growPriority` | Higher values receive automatically available space first. |
| `shrinkPriority` | Higher values are protected from automatic compression longer. |
| `grow` | Relative automatic-growth weight among panes with the same priority. `0` disables automatic growth, but does not prevent direct or cascading sash resize. |

Direct sash drags resize adjacent panes first, then cascade within the same side after a pane reaches its minimum or maximum. If pane minimum sizes cannot fit, the group preserves those constraints and provides overflow on the layout axis. If pane maximum sizes consume less than the container, the remaining trailing area stays empty.

Set `compact-mode="stacked"` explicitly when a compact layout should render panes vertically instead of using tabs.

For two-pane layouts, `primary-title` and `secondary-title` provide the visible tab names and separator names. The primary and secondary slots remain available in both compact modes and receive `compact`, `stacked`, and `active` state.

`active-pane-id` supports both controlled `v-model` and uncontrolled `default-active-pane-id` usage. Invalid or `tabDisabled` ids fall back to the first enabled tab. Calling the exposed `activatePane(id)` method follows the same validation.

When `storage-key` is set, preferred horizontal and vertical sizes and the latest user-resize anchors are stored under a versioned `.splitGroup.v1` key. Container compression only affects resolved layout sizes and does not overwrite long-term preferences. A drag anchor keeps the current boundary exact while later expansion restores untouched pane preferences before distributing additional growth. Pane ids therefore need to remain stable across releases; old two-pane storage keys are intentionally not migrated.

### Sash And Pointer Sessions

`WorkbenchSash` is the shared visual and accessible separator primitive. It is absolutely positioned over a layout boundary, does not consume grid/flex space, and requires a complete `value-now`, `value-min`, and `value-max` range. The consumer owns size calculations and keyboard behavior.

`usePointerDrag` and `canStartPointerDrag` are available from both `@workbench-kit/vue` and `@workbench-kit/vue/composables`. The composable owns pointer capture, pointer-id filtering, cancellation, lost capture, blur/unmount cleanup, and an optional global cursor. It intentionally does not own geometry or size constraints.

```ts
import { usePointerDrag } from "@workbench-kit/vue/composables";

const resize = usePointerDrag({
  cursor: "col-resize",
  onMove: ({ deltaX }) => updateLayout(deltaX),
  onEnd: ({ cancelled }) => finishLayout(cancelled)
});
```

## Login Pages

Use `WorkbenchLoginPage` for shared login UI. It is intentionally UI-only: the consuming application owns session checks, password/passkey APIs, redirects, and confirmation dialogs.

```vue
<script setup lang="ts">
import { WorkbenchLoginPage } from "@workbench-kit/vue";

const username = ref("");
const password = ref("");
const pending = ref(false);

async function submitLogin() {
  pending.value = true;
  try {
    // Call the app-owned login API here.
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <WorkbenchLoginPage
    v-model:password="password"
    v-model:username="username"
    brand-label="Auth Server"
    :pending="pending"
    @submit="submitLogin"
  />
</template>
```

## Dialogs And Windows

`WorkbenchDialog` is the route-page friendly dialog primitive. It preserves a simple `v-model` API and does not require mounting `WorkbenchRoot`.

```vue
<WorkbenchDialog v-model="open" title="Edit item">
  ...
</WorkbenchDialog>
```

For movable or resizable dialogs, mount the page under `WorkbenchPageRoot` or `WorkbenchRoot` and open a runtime dialog:

```ts
import { WorkbenchMultiSelect, useWorkbenchWindows } from "@workbench-kit/vue";

const { openDialog } = useWorkbenchWindows();

const result = await openDialog<{ scopes: string[] }>({
  title: "Edit scopes",
  size: "lg",
  modal: true,
  movable: true,
  resizable: true,
  schema: {
    fields: [
      {
        kind: "custom",
        key: "scopes",
        label: "Scopes",
        defaultValue: currentScopes,
        component: WorkbenchMultiSelect,
        props: { options: allScopes }
      }
    ]
  },
  actions: [{ id: "save", label: "Save", variant: "primary" }]
});
```

When a component block contains a workspace-like layout that should follow a resizable window's height, opt it into the remaining content space explicitly:

```ts
await openDialog({
  title: "Inspect resource",
  size: "xl",
  blocks: [{ kind: "component", component: ResourceInspector, grow: true }]
});
```

Blocks remain content-sized by default, so compact confirmation dialogs are unaffected.

Component blocks can write state into their injected `values` object and let the native window footer derive its action label and disabled state:

```ts
actions: [{
  id: "save",
  label: ({ values }) => values.exists ? "Update" : "Add",
  disabled: ({ values }) => values.valid !== true,
  run: ({ values }) => values.entry
}]
```

`WindowSurface` is the only implementation of window movement, window sizing, maximize, and viewport bounds. Shared pointer-session mechanics live in `usePointerDrag`; do not duplicate window geometry behavior in app wrappers or primitives.

`WorkbenchConfirmDialog` is intentionally backward-compatible with the basic confirm shape:

```vue
<WorkbenchConfirmDialog
  v-model="open"
  title="Please confirm"
  message="Continue?"
  confirm-text="Confirm"
  cancel-text="Cancel"
/>
```

Optional behavior such as auto-confirm countdown should be added through optional props, not by changing the existing confirm contract.

## Theme Templates And Contract

The consuming app owns its final theme values, but it does not need to define every token from scratch. Import a palette when the built-in look fits, and optionally override `--accent` (or `--accent-light` / `--accent-dark`).

`@workbench-kit/vue/style.css` provides default layout/typography sizing tokens (`--activity-bar-width`, `--font-*`, `--line-height-ui`) as well as derived accent/status tokens (`color-mix(...)`). Palette files or custom themes only need to define the semantic surface, border, text, accent, status base (`--success`, `--warning`, `--danger`, `--info`), scrollbar, and shadow colors.

## 按类型切换对象表单

对对象 union 的 `SchemaMeta` 添加可选的 `discriminator`（例如 `"type"`），
并在每个对象分支中为该字段声明不同的 literal 值。`SchemaNode` 会按当前值选中分支，
只渲染该分支适用字段；判别字段由上层下拉框管理，不重复渲染。

切换时通过 `projectSchemaVariant(node, value)` 投影到目标分支：保留适用字段及嵌套清单，
写入目标 literal，移除不适用字段，使用目标 schema 默认值。passthrough 对象保留自定义键。
投影创建新值，不修改原值，也支持 Vue 响应式对象。该函数从 `@workbench-kit/vue` 和
`@workbench-kit/vue-resource-editor` 导出，可用于业务层的预览或测试。

此能力不含供应商、模型、网络或业务目录规则。未提供 `discriminator` 的 union 继续使用原有行为；
旧 SchemaMeta 不需要修改。只读和禁用状态不触发切换，外部值刷新后重新按判别字段选择分支。

### 分区式 schema 表单

数值字段可用 `numberAlternatives: [{ value: "auto", label: "自动" }]` 声明额外的字符串选项。各 `value` 必须非空、唯一，且不能与数字输入混淆。表单选中后写入对应字符串，切回数值时发出 `undefined`，以默认值占位展示的表单会触发 `reset`。直接输入 `0` 会保留数值。宿主可用 `resolveNumberAlternative(schema, value)` 查询声明的选项，未命中时仍须执行数值校验。

`SchemaSectionForm` 用于需要在同一滚动区连续编辑的配置，如模型添加窗口。它和 `SchemaSettingsPage` 共用 `SchemaMeta`、`SchemaField` 及路径语义；普通设置导航仍可继续使用页面式 renderer。

```vue
<SchemaSectionForm
  :schema="schema"
  :values="draft"
  :issues="issues"
  @edit="(path, value) => updateDraft(path, value)"
  @reset="(path) => resetDraft(path)"
/>
```

对象层次合并为分区标题；数组条目展开为重复分区，增删与排序发出整条数组的 `edit`。组件不保存草稿，不请求服务。枚举集合使用 `kind: "enum-set"`、`values` 和可选 `valueLabels`；未设置、显式空集合和重置保持不同语义。`union` 按当前判别字段展示分支，禁用分支可保留现有值。字段问题沿用原始路径。

当前分区表单支持普通对象、数组、判别分支及标准标量控件。`record`、秘密和引用字段明确显示不支持，需使用页面式编辑器；不会隐式丢弃字段。

窗口中的 `component` block 设置 `grow: true` 可获得确定的初始视口。`initialMaximized: true` 可默认最大化，仍支持还原。需要连续提交的 footer action 设置 `closeOnSuccess: false`；业务回调成功后自行清理选择或输入。

## 页面浮窗、子窗与列表菜单

`useScopedFloatingWindows(defaults?)` 在同一页面并排打开非模态窗口。调用 `open(definition, { key, cascade: true })` 可为多个窗口设置错位布局，重复打开同一 key 会聚焦已有窗口。`focus(key)` 返回是否找到了窗口，`closeAll()` 关闭当前页面的浮窗。区域停用、KeepAlive 失活或组件卸载时会自动关闭这些窗口。

`useChildDialog(defaults?)` 返回 `openChild(definition, opener)`。传入父窗口的 `parentId` 和触发按钮，子窗口随父窗口关闭。给按钮设置稳定的 DOM ID，移动端关闭子窗、重新挂载父窗后可据此恢复焦点。

列表可使用 `useMenuTrigger({ source: "contextmenu", resolveItems: (row) => itemsFor(row) })`。行绑定 `@contextmenu="menu.onContextMenu($event, row)"` 和 `@keydown="menu.onKeydown($event, row)"`。鼠标菜单在点击位置展开，菜单键或 Shift+F10 在对应行展开。触摸长按可绑定同一 trigger 的 pointer 事件。菜单及待触发的长按随所属页面关闭。
