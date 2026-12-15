// @vitest-environment node
import { expect, it } from "vitest";
import {
  defineArray,
  defineEnum,
  defineLiteral,
  defineNumber,
  defineObject,
  defineRecord,
  defineString,
  defineUnion,
  defineVariantObject,
  exportSchemaForLLM,
} from "./index.js";

const field = defineNumber("费率", 0, {
  min: 0,
  max: 100,
  control: "range",
  commitOnBlur: true,
  numberAlternatives: [{ value: "unknown", label: "未知" }],
});
const schema = defineObject("配置", {
  items: defineRecord(
    "条目",
    defineVariantObject(
      "条目",
      {
        type: defineEnum("类型", ["a", "b"], { hasDefault: true, defaultValue: "a" }),
        token: defineString("令牌", "hidden-default", { secret: true }),
      },
      {
        variantBy: "type",
        variants: {
          a: { fields: { rate: field }, preview: "render-only" },
          b: {
            fields: { label: defineString("名称", "", { reference: { path: ["list"], label: "列表" } }) },
          },
        },
      },
    ),
  ),
  list: defineArray(
    "列表",
    defineUnion(
      "组合",
      [
        defineObject("A", { type: defineLiteral("a"), rate: field }),
        defineObject("B", { type: defineLiteral("b"), other: defineString("其它") }),
      ],
      { discriminator: "type" },
    ),
  ),
});
const values = {
  items: { "a.b/c": { type: "b", token: "private" }, other: { type: "a" } },
  list: [{ type: "a" }],
};

it("按段取活动分支，目录止于一级，不导出运行值、秘密默认值或渲染属性", () => {
  const orig = JSON.stringify(schema);
  const paths = [
    ["items", "a.b/c"],
    ["items", "a.b/c", "rate"],
    ["list", "0"],
    ["list", "01"],
  ];
  const view = exportSchemaForLLM(schema, { values, paths });
  expect(view.entries[0].schema).toMatchObject({
    activeVariant: "b",
    fields: { label: { reference: { path: ["list"] } }, token: { secret: true } },
  });
  expect(view.entries[0].schema?.fields).not.toHaveProperty("rate");
  expect(view.entries[1].schema).toBeUndefined();
  expect(view.entries[2].schema).toMatchObject({
    kind: "object",
    fields: { rate: { default: 0, min: 0, max: 100, numberAlternatives: field.numberAlternatives } },
  });
  expect(view.entries[3].schema).toBeUndefined();
  expect(JSON.stringify(view)).not.toMatch(/private|hidden-default|render-only|control|commitOnBlur/);
  const directory = exportSchemaForLLM(schema, { values, mode: "directory" });
  expect(directory.entries[0].schema?.fields).toMatchObject({
    items: { kind: "record" },
    list: { kind: "array" },
  });
  expect(JSON.stringify(directory)).not.toMatch(/token|recordValue|private/);
  expect(JSON.stringify(schema)).toBe(orig);
});

it("集合模板保留未选分支，批量详情按相同结构复用定义", () => {
  const view = exportSchemaForLLM(schema, {
    values,
    paths: [["items"], ["items", "other"], ["items", "new"]],
  });
  expect(view.entries[1].schema?.activeVariant).toBe("a");
  const ref = view.entries[2].schema?.$ref as string;
  expect(ref).toMatch(/^#\/definitions\//);
  expect(view.definitions?.[ref.split("/").pop()!]).toMatchObject({
    variants: { a: { fields: { rate: { min: 0 } } }, b: { fields: { label: { kind: "string" } } } },
  });
  expect(view.entries[0].schema?.recordValue).toMatchObject({ $ref: ref });
  expect(JSON.stringify(view)).not.toMatch(/private|hidden-default|render-only/);
});
