# @workbench-kit/schema

通过 `file:vendor/workbench-kit/packages/schema` 引用此源码包。服务端可直接使用 `planSettingsActivation(schema, startup, published)`，Vue 项目也可以从 `@workbench-kit/vue` 导入同一能力。

schema 节点的 `activation` 缺省或为 `"live"` 时应用已发布值。设为 `"restart"` 时，节点有变化便保留启动值，并在 `restartRequiredPaths` 中记录路径。路径用字符串数组表示，空数组表示根节点。

现有对象的字段和记录的稳定键分别生效。数组、联合分支和出现或消失的复合对象作为整体生效，含有重启节点时整个边界保留启动值。校验和默认值解析由宿主完成。两个输入应是对应 schema 已解析的 JSON 树，结果可能复用输入中的值，调用方将其视为只读。

页面可从聚合入口调用 `settingsActivationMessage(snapshot)`，按运行态和字段路径生成状态文案。保存及发布的时机由宿主管理。

## 面向语言模型的字段说明

`exportSchemaForLLM(schema, { values, paths, mode })` 从已有元数据派生字段说明。返回的 `entries` 与路径依次对应，未找到的路径没有 `schema`。不传路径时导出根节点。每条路径为字符串数组，数组下标也用字符串。目录模式 `directory` 只展开一级字段，默认模式 `detail` 展开对应子树并保留约束、默认值、引用和变体语义。集合模板保留各分支，具体条目按传入值选择分支。重复结构使用 `$ref` 指向同一结果中的 `#/definitions/…`，字段自身的标题保留在引用处。

```ts
const description = exportSchemaForLLM(schema, {
  paths: [["items", "a.b/c"], ["items", "second"]],
  values,
  mode: "detail",
});
```

`values` 仅用于定位和选择分支。宿主负责提供脱敏的当前值、候选集合、校验问题和版本信息。秘密字段不导出默认值。此输出用于说明可编辑结构，写操作仍通过宿主原有校验。
