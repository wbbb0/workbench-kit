import { flushPromises, mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { buildUiTree, type SchemaMeta } from "../types";
import SchemaNode from "./SchemaNode.vue";

const required = { optional: false, hasDefault: false };
const count: SchemaMeta = { ...required, kind: "number" };
function object(fields: Record<string, SchemaMeta>): SchemaMeta {
  return {
    ...required,
    kind: "object",
    fields: Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, { schema }])),
  };
}

function errorFor(control: HTMLInputElement | HTMLButtonElement) {
  expect(control.getAttribute("aria-invalid")).toBe("true");
  return document.getElementById(control.getAttribute("aria-describedby") ?? "")?.textContent;
}

it("将判别字段错误关联到分支选择器，活动分支保留字段错误", async () => {
  const schema: SchemaMeta = {
    ...required,
    kind: "union",
    discriminator: "type",
    options: [
      object({ type: { ...required, kind: "literal", value: "one" }, count }),
      object({ type: { ...required, kind: "literal", value: "two" }, count }),
    ],
  };
  const wrapper = mount(SchemaNode, {
    attachTo: document.body,
    props: {
      node: buildUiTree(schema), modelValue: { type: "one", count: 1 }, focusPath: ["type"],
      issues: [
        { path: [], message: "需要有效分支" },
        { path: ["type"], message: "类型错误" },
        { path: ["count"], message: "数量错误" },
      ],
    },
  });
  try {
    await flushPromises();
    const selector = wrapper.get<HTMLButtonElement>("[data-workbench-select]").element;
    expect(document.activeElement).toBe(selector);
    expect(errorFor(selector)).toBe("需要有效分支类型错误");
    expect(wrapper.text().match(/类型错误/g)).toHaveLength(1);
    expect(errorFor(wrapper.get<HTMLInputElement>('input[type="number"]').element)).toBe("数量错误");
    await wrapper.setProps({ focusPath: ["count"], modelValue: { type: "two", count: 2 } });
    await flushPromises();
    const input = wrapper.get<HTMLInputElement>('input[type="number"]').element;
    expect(document.activeElement).toBe(input);
    expect(errorFor(input)).toBe("数量错误");
    expect(wrapper.text().match(/类型错误/g)).toHaveLength(1);
  } finally { wrapper.unmount(); }
});

it("各自关联分组开关与变体错误，折叠只计数隐藏的普通字段", async () => {
  const group: SchemaMeta = {
    ...object({
      enabled: { ...required, kind: "boolean" },
      type: { ...required, kind: "enum", values: ["one", "two"] },
      count,
    }),
    toggleField: "enabled",
    variantBy: "type",
    variants: { one: { title: "One" }, two: { title: "Two" } },
  };
  const wrapper = mount(SchemaNode, {
    attachTo: document.body,
    props: {
      node: buildUiTree(object({ group })), modelValue: { group: { enabled: true, type: "one" } },
      issues: [
        { path: ["group", "enabled"], message: "开关错误" },
        { path: ["group", "type"], message: "变体错误" },
        { path: ["group", "count"], message: "数量错误" },
      ],
    },
  });
  try {
    const toggle = wrapper.get<HTMLInputElement>('input[type="checkbox"]').element;
    expect(errorFor(toggle)).toBe("开关错误");
    expect(wrapper.text()).toContain("1 项错误");
    await wrapper.setProps({ focusPath: ["group", "type"] });
    await flushPromises();
    const selector = wrapper.get<HTMLButtonElement>("[data-workbench-select]").element;
    expect(document.activeElement).toBe(selector);
    expect(errorFor(selector)).toBe("变体错误");
    expect(errorFor(wrapper.get<HTMLInputElement>('input[type="number"]').element)).toBe("数量错误");
    await wrapper.setProps({
      focusPath: ["group", "enabled"], modelValue: { group: { enabled: false, type: "one" } },
    });
    await flushPromises();
    expect(document.activeElement).toBe(toggle);
    expect(errorFor(toggle)).toBe("开关错误");
    expect(wrapper.find("[data-workbench-select]").exists()).toBe(false);
    for (const message of ["开关错误", "变体错误", "数量错误"]) {
      expect(wrapper.text().match(new RegExp(message, "g"))).toHaveLength(1);
    }
  } finally { wrapper.unmount(); }
});
