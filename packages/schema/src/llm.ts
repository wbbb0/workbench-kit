import { redactSecrets } from "./secrets.js";
import {
  listNumberAlternatives,
  ownProperty,
  resolveObjectFields,
  resolveObjectVariantKey,
  resolveSchemaBranch,
  schemaAtPath,
  valueAtPath,
} from "./traversal.js";
import type { ObjectFieldMeta, SchemaMeta } from "./types.js";

export interface LLMSchemaOptions {
  /** 仅用于定位字段和选择分支，导出结果不包含运行时值。 */
  values?: unknown;
  paths?: readonly (readonly string[])[];
  mode?: "directory" | "detail";
}

type Node = Record<string, unknown>;

// 只导出理解和写入字段所需的元数据。展示预览、控件及编辑行为不进入模型上下文。
const semanticKeys = [
  "activation",
  "variantBy",
  "variantPreserve",
  "toggleField",
  "unknownKeys",
  "recordOverrides",
  "discriminator",
  "values",
  "valueLabels",
  "format",
  "step",
  "integer",
  "min",
  "max",
  "nonempty",
  "trim",
  "noCredentials",
  "value",
  "dynamicRef",
  "reference",
  "suggestions",
] as const satisfies readonly (keyof SchemaMeta)[];

/** 一次调用中的路径共享定义。目录仅展开一级，详情展开所选子树。 */
export function exportSchemaForLLM(root: SchemaMeta, options: LLMSchemaOptions = {}) {
  const { values, paths = [[]], mode = "detail" } = options;
  const groups = new Map<string, Node[]>();

  function fieldsOf(fields: Record<string, ObjectFieldMeta>, current: unknown, depth: number): Node {
    return Object.fromEntries(
      Object.entries(fields).map(([name, field]) => [
        name,
        project(field.schema, valueAtPath(current, [name]), depth + 1, field),
      ]),
    );
  }

  function project(raw: SchemaMeta, current: unknown, depth: number, field?: ObjectFieldMeta): Node {
    const schema = resolveSchemaBranch(raw, current);
    const node: Node = { kind: schema.kind };
    const title = field?.title ?? raw.title ?? schema.title;
    const description = field?.description ?? raw.description ?? schema.description;
    if (title) node.title = title;
    if (description) node.description = description;
    if (raw.optional) node.optional = true;
    if (raw.disabled || schema.disabled) node.disabled = true;
    if (raw.secret || schema.secret) return { ...node, secret: true };
    if (mode === "directory" && depth > 0) return node;

    if (mode === "detail") {
      for (const key of semanticKeys) {
        const value = schema[key] ?? raw[key];
        if (value !== undefined) node[key] = value;
      }
      if (raw.hasDefault) node.default = redactSecrets(raw, raw.defaultValue, [], {});
      const alternatives = listNumberAlternatives(schema);
      if (alternatives.length) node.numberAlternatives = alternatives;
      if (schema.item) node.item = project(schema.item, undefined, depth + 1);
      if (schema.key) node.key = project(schema.key, undefined, depth + 1);
      if (schema.recordValue) node.recordValue = project(schema.recordValue, undefined, depth + 1);
      if (schema.options)
        node.options = schema.options.map((option) => project(option, undefined, depth + 1));
    }

    // 集合模板和待创建的条目没有选中分支，不能套用某个已有条目或默认分支。
    const key = current === undefined ? undefined : resolveObjectVariantKey(schema, current);
    const active = key === undefined ? undefined : ownProperty(schema.variants, key);
    if (schema.fields) {
      node.fields = fieldsOf(active ? resolveObjectFields(schema, current) : schema.fields, current, depth);
    }
    if (schema.variantBy && schema.variants) {
      node.variantBy = schema.variantBy;
      if (active) node.activeVariant = key;
      node.variants = Object.fromEntries(
        Object.entries(schema.variants).map(([name, variant]) => [
          name,
          {
            ...(variant.title && { title: variant.title }),
            ...(variant.description && { description: variant.description }),
            ...(variant.disabled && { disabled: true }),
            ...(!active && variant.fields && { fields: fieldsOf(variant.fields, undefined, depth) }),
          },
        ]),
      );
    }

    if (mode === "detail" && (node.fields || node.item || node.recordValue || node.options)) {
      // 同一结构常有不同的字段标题，标题保留在引用处。
      const { title: _title, ...shape } = node;
      const signature = JSON.stringify(shape);
      if (signature.length >= 200) {
        const group = groups.get(signature);
        if (group) group.push(node);
        else groups.set(signature, [node]);
      }
    }
    return node;
  }

  const entries = paths.map((path) => {
    const schema = schemaAtPath(root, values, path);
    return { path, schema: schema ? project(schema, valueAtPath(values, path), 0) : undefined };
  });
  // 所有节点均为新建对象。按子树先于父树的顺序提取定义，不触碰源 schema。
  const definitions: Record<string, Node> = {};
  let count = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const id = "S" + ++count;
    const { title: _title, ...definition } = group[0]!;
    definitions[id] = definition;
    for (const node of group) {
      for (const key of Object.keys(definition)) delete node[key];
      node.$ref = "#/definitions/" + id;
    }
  }
  return { entries, ...(count > 0 && { definitions }) };
}
