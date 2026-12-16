# @workbench-kit/vue-resource-editor

Schema 驱动资源编辑器包，提供资源编辑器类型、递归 schema 编辑组件、草稿状态、资源编辑状态工厂和 editor client 契约。

这个包不负责请求后端、路由跳转或 toast 展示。业务项目需要实现 `ResourceEditorClient`，再把数据和状态接入页面。

## 依赖

在应用根目录初始化 `vendor/workbench-kit` 子模块，再将以下内容合并到应用的 `package.json`。

```json
{
  "private": true,
  "workspaces": ["vendor/workbench-kit/packages/vue-workbench"],
  "dependencies": {
    "@workbench-kit/vue-resource-editor": "file:vendor/workbench-kit/packages/vue-resource-editor",
    "@workbench-kit/schema": "file:vendor/workbench-kit/packages/schema",
    "@lucide/vue": "^1.87.0",
    "vue": "^3.5.0"
  }
}
```

从应用根目录运行 `npm install` 并保存锁文件。工作区会链接本地 `@workbench-kit/vue-workbench` 并安装其运行时依赖。后续检出使用 `npm ci`。聚合入口接入方式见 [Usage](../../docs/usage.md)。

## 样式和 Tailwind source

本包组件依赖 `@workbench-kit/vue-workbench` 的基础样式和 primitives。业务项目必须完成 workbench 样式接入，可以直接使用内置主题模板：

```css
@import "@workbench-kit/vue-workbench/theme/midnight.css";
@import "tailwindcss";
@import "@workbench-kit/vue-workbench/style.css";
```

如果本包以源码包形式位于业务源码目录之外，还需要把包源码加入 Tailwind source：

```css
@source "../../../vendor/workbench-kit/packages/vue-resource-editor/src";
```

如果包来自 `node_modules`，路径通常类似：

```css
@source "../node_modules/@workbench-kit/vue-resource-editor";
```

路径以当前 CSS 文件位置为准。

## 入口

```ts
import {
  SchemaNode,
  SchemaField,
  createResourceEditorState,
  configureResourceEditorClient,
  useResourceEditorClient,
  useEditorDraftState,
  type ResourceEditorClient,
  type ResourceEditorState,
  type EditorModel,
  type EditorResourceSummary
} from "@workbench-kit/vue-resource-editor";
```

## Client adapter

业务项目需要把自己的 HTTP API 或本地数据源适配成 `ResourceEditorClient`：

```ts
import type { ResourceEditorClient } from "@workbench-kit/vue-resource-editor";

export const editorApi: ResourceEditorClient = {
  async list() {
    return requestJson("/api/editor/resources");
  },
  async load(key) {
    return requestJson(`/api/editor/resources/${encodeURIComponent(key)}`);
  },
  async validate(key, value) {
    return requestJson(`/api/editor/resources/${encodeURIComponent(key)}/validate`, {
      method: "POST",
      body: JSON.stringify({ value })
    });
  },
  async save(key, value) {
    return requestJson(`/api/editor/resources/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value })
    });
  }
};
```

应用启动时可以注册 active client：

```ts
import { configureResourceEditorClient } from "@workbench-kit/vue-resource-editor";
import { editorApi } from "./api/editor";

configureResourceEditorClient(editorApi);
```

## ResourceEditorClient 返回结构

`list()` 返回资源摘要：

```ts
{
  resources: [
    {
      key: "config.global",
      title: "Global Config",
      domain: "config",
      kind: "layered",
      editable: true
    }
  ]
}
```

`load(key)` 返回完整 editor model：

```ts
{
  editor: {
    key: "config.global",
    title: "Global Config",
    editable: true,
    kind: "layered",
    writableLayerKey: "instance",
    layers: [],
    schemaMeta,
    uiTree,
    template,
    schemaDefaultValue,
    currentValue,
    referenceValue,
    effectiveValue,
    editorFeatures
  }
}
```

其中：

- `schemaMeta` 是 schema 元数据。
- `uiTree` 是用于渲染的 UI 树。
- `currentValue` 是当前可编辑层的值。
- `referenceValue` 是参考层或继承值。
- `schemaDefaultValue` 是 schema 默认值展开后的最低优先级值。
- `effectiveValue` 是最终生效值。
- `editorFeatures` 控制参考背景、unset 行为和 draft effective 计算方式。

`options(key)` 是可选的动态选项接口。字符串节点继续使用扁平清单：

```ts
{ options: ["alpha", "beta"] }
```

当 `UiNode.kind === "group"` 且对象 schema 带有 `dynamicRef` 时，`SchemaNode` 会把该节点渲染为通用的两级联动选择器。此时接口返回分组清单：

```ts
{
  groups: [
    {
      key: "group-a",
      label: "分组 A",
      options: [
        {
          key: "item-a",
          label: "选项 A",
          value: { source: "group-a", item: "item-a" },
          description: "可选说明",
          disabled: false
        }
      ]
    }
  ]
}
```

`key` 只承担选择器身份，`value` 是选择后写回草稿的完整值。切换分组时，新分组若有同 key 的可用选项，会自动保留该选项并写回新分组的完整 `value`；否则清空当前值。

## createResourceEditorState

`createResourceEditorState` 封装资源列表、选中项、加载、草稿、校验、保存和 reload。

```ts
import {
  createResourceEditorState,
  type ResourceEditorState
} from "@workbench-kit/vue-resource-editor";
import { useWorkbenchNavigation, useWorkbenchToasts } from "@workbench-kit/vue-workbench";
import { editorApi } from "../api/editor";

export function useConfigEditor(): ResourceEditorState {
  const toast = useWorkbenchToasts();
  const navigation = useWorkbenchNavigation();

  return createResourceEditorState({
    client: editorApi,
    domain: "config",
    editableOnly: true,
    onSelect: () => navigation.showArea("mainArea"),
    notify: (notification) => toast.push(notification),
    saveSuccessMessage: (path) => `已保存 -> ${path}`
  });
}
```

常用字段：

- `resources`：资源列表。
- `selectedKey`：当前资源 key。
- `model`：当前 editor model。
- `loading` / `saving` / `validating`：异步状态。
- `draftValue`：当前草稿值，可直接绑定 `SchemaNode`。
- `referenceValue`：参考值。
- `storedDraftValue`：已保存的当前层值。
- `effectiveValue`：最终生效值。
- `isDirty`：草稿是否已改动。
- `canValidate` / `canSave`：按钮可用性。
- `refreshResources()`：刷新资源列表。
- `selectResource(key)`：切换资源并触发加载。
- `updateDraft(value)`：更新草稿。
- `validate()`：调用 client 校验。
- `save()`：调用 client 保存并重新加载。
- `reloadFromServer()`：丢弃本地草稿并重新加载服务端值。

## 渲染 SchemaNode

`SchemaNode` 是递归 schema 编辑器。业务页面负责布局、toolbar、列表和按钮。

```vue
<script setup lang="ts">
import { onMounted } from "vue";
import { SchemaNode } from "@workbench-kit/vue-resource-editor";
import { useConfigEditor } from "./useConfigEditor";

const editor = useConfigEditor();

async function beforeRecordMutation(event) {
  // 可在这里确认危险操作，或先完成其它资源的联动准备。
  return window.confirm(event.kind === "remove" ? "确认删除？" : "确认重命名？");
}

onMounted(() => {
  void editor.refreshResources();
});
</script>

<template>
  <section v-if="editor.model" class="flex min-h-0 flex-1 flex-col">
    <header class="panel-header flex items-center justify-between border-b px-3 py-2">
      <span class="font-medium">{{ editor.model.title }}</span>
      <div class="flex gap-2">
        <button class="btn btn-secondary" :disabled="!editor.canValidate" @click="editor.validate">
          验证
        </button>
        <button class="btn btn-primary" :disabled="!editor.canSave" @click="editor.save">
          保存
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-auto p-3">
      <SchemaNode
        :node="editor.model.uiTree"
        v-model="editor.draftValue"
        :inherited="editor.referenceValue"
        :stored-value="editor.storedDraftValue"
        :effective-value="editor.effectiveValue"
        :editor-features="editor.model.editorFeatures"
        :before-record-mutation="beforeRecordMutation"
      />
    </div>
  </section>
</template>
```

`beforeRecordMutation` 会在 record 的显式 rename/remove 写入本地草稿前调用。事件包含 record 节点的 `path`、原 `key`，rename 还包含 `nextKey`；返回或解析为 `false` 会取消变更。回调会递归传递，因此通常只需在根 `SchemaNode` 上设置。

## 职责边界

本包负责：

- schema 树渲染。
- 字段编辑。
- 草稿、参考值、有效值的状态组织。
- validate/save/reload 的通用状态流程。

业务项目负责：

- 后端 API。
- schema 元数据生成。
- resource 注册。
- 页面布局和 toolbar。
- toast 和导航接线。
- 权限、认证、业务字段含义。

### 设置页的默认值与外部搜索

`SchemaSettingsPage` 可设置 `defaultsAsPlaceholders`：`values` 用于结构/引用解析及默认提示，`overrides` 提供实际输入值（应包含宿主尚未保存的编辑缓冲）。未覆盖输入为空，默认值作为 placeholder；显式 `0`、`false` 不会被视为缺失。清空普通标量输入发出 `reset`；布尔字段未覆盖时显示未定态。默认关闭此选项，原有有效值展示不变。

`searchEnabled=false` 允许宿主在侧栏复用 `searchSettings` 与 `pageState.query`；此时查询不覆盖详情表单，导航不清空外部查询。非文本控件与标签同行，窄容器自动换行。

### 设置引用字段

`SchemaSettingsPage` 与 `SchemaSectionForm` 共用引用选择字段。可通过 `referenceOptions` 提供按字段路径组织的候选项，对末段使用 `*` 可覆盖同一列表内的各行。候选可用 `group` 分组，缺失选项的现存引用会显示原值。当 `defaultsAsPlaceholders` 开启时，未覆盖的引用使用生效值或 schema 默认值作为提示，显式空值显示“未选择”。

宿主可传入 `referenceActions(path): readonly WorkbenchSelectAction[]`。选择某个快捷操作时表单发出 `referenceAction(path, id)`，路径保留实际数组下标。宿主通过原编辑入口应用操作结果。

### 类型化输入

SchemaMeta.format 支持 date/time/datetime-local/date-time/email/url/http-url；数值具有有限 min/max 时自动使用滑条+输入框，step 支持步长，control="number" 强制只用输入框。format="duration" 表示毫秒时长，timescale（ms/s/min/h/d，默认 ms）指定初始显示单位；切换单位不发出更新事件，编辑值转换为毫秒。preserveRawNumber 继续保留未完成输入，最终校验由宿主负责。

树形编辑器 `SchemaNode` 接收可选的 `issues`（每项包含 `path` 和 `message`）与 `focusPath`。路径使用字段分段，数组下标可传数字或字符串。折叠分组显示错误数，定位请求展开目标所在分支并聚焦控件，隐藏字段的错误留在可见祖先。三种布局都支持 `preserveRawNumber`。树布局默认提交数值，分区和页面布局默认保留普通数值输入的原文。
