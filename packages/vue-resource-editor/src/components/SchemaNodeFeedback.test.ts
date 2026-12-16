import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent } from "vue";
import { expect, it, vi } from "vitest";
import SchemaSectionForm from "./SchemaSectionForm.vue";
import SchemaSettingsPage from "./SchemaSettingsPage.vue";
import SchemaNode from "./SchemaNode.vue";
import { buildUiTree, type SchemaMeta } from "../types";

const number: SchemaMeta = { kind: "number", title: "Count", optional: true, hasDefault: false };
function object(fields: Record<string, SchemaMeta>): SchemaMeta {
  return {
    kind: "object", optional: false, hasDefault: false,
    fields: Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, { schema }])),
  };
}
const node = buildUiTree(object({ group: object({ count: number }) }));

it("组与操作按钮可嵌入表单，标签在多个树实例间独立", async () => {
  const submit = vi.fn();
  const wrapper = mount(defineComponent({
    components: { SchemaNode },
    setup: () => ({ node, submit, features: { unsetMode: "reference", unsetActionLabel: "Restore", showReferenceBackdrop: true } }),
    template: '<form @submit.prevent="submit"><SchemaNode v-for="i in 2" :key="i" :node="node" :model-value="{group:{count:2}}" :editor-features="features" /></form>',
  }), { attachTo: document.body });
  try {
    for (const toggle of wrapper.findAll("button[aria-expanded]")) {
      expect(toggle.attributes("aria-expanded")).toBe("false");
      (toggle.element as HTMLButtonElement).click();
      await flushPromises();
      expect(toggle.attributes("aria-expanded")).toBe("true");
    }
    const inputs = wrapper.findAll<HTMLInputElement>('input[type="number"]');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]!.element.id).not.toBe(inputs[1]!.element.id);
    for (const input of inputs) expect(wrapper.get(`label[for="${input.element.id}"]`).text()).toContain("Count");
    for (const button of wrapper.findAll("button")) expect(button.attributes("type")).toBe("button");
    (wrapper.get('button[title="Restore"]').element as HTMLButtonElement).click();
    expect(submit).not.toHaveBeenCalled();
  } finally { wrapper.unmount(); }
});

it("按字段路径展示错误并展开定位，清除错误保留草稿与焦点", async () => {
  const wrapper = mount(SchemaNode, { props: {
    node, modelValue: {}, issues: [{ path: ["group", "count"], message: "需要正数" }],
  }, attachTo: document.body });
  try {
    expect(wrapper.find('input[type="number"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("1 项错误");
    await wrapper.setProps({ focusPath: ["group", "count"] });
    await flushPromises();
    const input = wrapper.get<HTMLInputElement>('input[type="number"]');
    expect(document.activeElement).toBe(input.element);
    expect(input.attributes("aria-invalid")).toBe("true");
    expect(document.getElementById(input.attributes("aria-describedby")!)?.textContent).toContain("需要正数");
    await wrapper.setProps({ issues: [] });
    expect(input.attributes("aria-invalid")).toBeUndefined();
    expect(wrapper.text()).not.toContain("需要正数");
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  } finally { wrapper.unmount(); }
});

it("用字符串下标定位数组与含点号的字典键，只打开目标分支一次", async () => {
  const item: SchemaMeta = { kind: "array", optional: false, hasDefault: false, item: number };
  const records: SchemaMeta = { kind: "record", optional: false, hasDefault: false, recordValue: item };
  const target = ["catalog", "a.b", "0"];
  const wrapper = mount(SchemaNode, { props: {
    node: buildUiTree(object({ catalog: records, other: object({ value: number }) })),
    modelValue: { catalog: { "a.b": [2] } }, focusPath: target,
    issues: [{ path: ["catalog", "a.b", 0], message: "此值无效" }],
  }, attachTo: document.body });
  try {
    await flushPromises();
    const input = wrapper.get('input[type="number"]');
    expect(document.activeElement).toBe(input.element);
    expect(input.attributes("aria-invalid")).toBe("true");
    const buttons = wrapper.findAll("button[aria-expanded]");
    const entry = buttons.find(b => b.text().includes("a.b"))!;
    expect(buttons.find(b => b.text() === "other")!.attributes("aria-expanded")).toBe("false");
    await entry.trigger("click");
    expect(wrapper.find('input[type="number"]').exists()).toBe(false);
    (entry.element as HTMLButtonElement).focus();
    await entry.trigger("click");
    await flushPromises();
    expect(document.activeElement).toBe(entry.element);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  } finally { wrapper.unmount(); }
});

it("树、分区和页面都可选择数值草稿格式，并保留各自的默认值", async () => {
  const schema = object({ count: number });
  for (const raw of [undefined, true, false]) {
    const options = raw === undefined ? {} : { preserveRawNumber: raw };
    const tree = mount(SchemaNode, { props: { node: buildUiTree(schema), modelValue: {}, ...options } });
    const section = mount(SchemaSectionForm, { props: { schema, values: {}, ...options } });
    const page = mount(SchemaSettingsPage, { props: { schema, values: {}, overrides: {}, path: [], ...options } });
    try {
      await tree.get("input.input-base").setValue("0");
      expect(tree.emitted("update:modelValue")?.at(-1)).toEqual([{ count: raw ? "0" : 0 }]);
      for (const wrapper of [section, page]) {
        await wrapper.get("input.input-base:not([type=search])[id]").setValue("0");
        expect(wrapper.emitted("edit")?.at(-1)).toEqual([["count"], raw === false ? 0 : "0"]);
      }
    } finally { tree.unmount(); section.unmount(); page.unmount(); }
  }
});


it("折叠状态下定位变体选择器与关闭的开关，保留当前配置", async () => {
  const provider = {
    ...object({ type: { kind: "enum", optional: false, hasDefault: false, values: ["one", "two"] } }),
    variantBy: "type", variants: { one: { title: "One" }, two: { title: "Two" } },
  };
  const gated = { ...object({ enabled: { kind: "boolean", optional: false, hasDefault: false }, count: number }), toggleField: "enabled" };
  const wrapper = mount(SchemaNode, { props: {
    node: buildUiTree(object({ provider, gated })), modelValue: { provider: { type: "one" }, gated: { enabled: false } },
    issues: [{ path: ["gated", "count"], message: "请检查参数" }],
  }, attachTo: document.body });
  try {
    await wrapper.setProps({ focusPath: ["provider", "type"] });
    await flushPromises();
    expect(document.activeElement).toBe(wrapper.get("[data-workbench-select]").element);
    await wrapper.setProps({ focusPath: ["gated", "enabled"] });
    await flushPromises();
    expect(document.activeElement).toBe(wrapper.get('input[type="checkbox"]').element);
    expect(wrapper.text()).toContain("请检查参数");
    expect(wrapper.find('input[type="number"]').exists()).toBe(false);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  } finally { wrapper.unmount(); }
});
