import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import SchemaNode from "./SchemaNode.vue";
import { configureResourceEditorClient } from "../resourceEditorClient";
import { buildUiTree, type EditorOptionsResult, type SchemaMeta } from "../types";

const focusVisits = vi.hoisted(() => vi.fn());
vi.mock(import("../composables/treeFeedback"), async importOriginal => {
  const original = await importOriginal();
  return {
    ...original,
    useTreeFocusRequest(source, path, element, resolve) {
      return original.useTreeFocusRequest(source, path, element, (...request) => {
        focusVisits(path());
        return resolve(...request);
      });
    },
  } satisfies typeof original;
});

enableAutoUnmount(afterEach);
afterEach(() => {
  configureResourceEditorClient(null);
  focusVisits.mockClear();
  vi.restoreAllMocks();
});

const required = { optional: false, hasDefault: false };
const text: SchemaMeta = { ...required, kind: "string" };
const remote: SchemaMeta = { ...text, dynamicRef: "remote" };
const grouped: SchemaMeta = { ...required, kind: "object", fields: {}, dynamicRef: "remote" };

function object(fields: Record<string, SchemaMeta>, title?: string): SchemaMeta {
  return {
    ...required, kind: "object", title,
    fields: Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, { schema }])),
  };
}

function deferOptions() {
  let resolve!: (result: EditorOptionsResult) => void;
  let reject!: (error: Error) => void;
  const pending = new Promise<EditorOptionsResult>((success, fail) => {
    resolve = success;
    reject = fail;
  });
  const unused = async () => { throw new Error("unused"); };
  configureResourceEditorClient({ list: unused, load: unused, validate: unused, save: unused, options: () => pending });
  return { resolve, reject };
}

it("1000 个已挂载字段中只访问根与目标，重复路径仍可重新聚焦", async () => {
  const node = buildUiTree(object(Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`field${i}`, text]))));
  const wrapper = mount(SchemaNode, { props: { node, modelValue: {} }, attachTo: document.body });
  const fields = wrapper.findAll<HTMLTextAreaElement>("textarea");
  expect(fields).toHaveLength(1000);
  expect(focusVisits).not.toHaveBeenCalled();

  await wrapper.setProps({ focusPath: ["field999"] });
  await flushPromises();
  expect(focusVisits.mock.calls).toEqual([[[]], [["field999"]]]);
  expect(document.activeElement).toBe(fields[999]!.element);

  fields[0]!.element.focus();
  focusVisits.mockClear();
  await wrapper.setProps({ focusPath: ["field999"] });
  await flushPromises();
  expect(focusVisits.mock.calls).toEqual([[[]], [["field999"]]]);
  expect(document.activeElement).toBe(fields[999]!.element);
});

it("在 union 的相同路径上进入当前分支，判别字段停在选择器", async () => {
  const variant: SchemaMeta = {
    ...required, kind: "union", discriminator: "type",
    options: ["one", "two"].map(value => object({
      type: { ...required, kind: "literal", value },
      [value]: text,
    }, value)),
  };
  const wrapper = mount(SchemaNode, {
    props: { node: buildUiTree(object({ variant })), modelValue: { variant: { type: "two", two: "current" } } },
    attachTo: document.body,
  });

  await wrapper.setProps({ focusPath: ["variant", "two"] });
  await flushPromises();
  expect(document.activeElement).toBe(wrapper.get("textarea").element);
  expect(focusVisits.mock.calls).toEqual([[[]], [["variant"]], [["variant"]], [["variant", "two"]]]);

  focusVisits.mockClear();
  await wrapper.setProps({ focusPath: ["variant", "type"] });
  await flushPromises();
  expect(document.activeElement).toBe(wrapper.get("[data-workbench-select]").element);
  expect(focusVisits.mock.calls).toEqual([[[]], [["variant"]]]);
});

it.each([
  { schema: remote, response: { options: ["Alpha"] }, control: "[data-workbench-select]" },
  { schema: grouped, response: { groups: [{ key: "alpha", label: "Alpha", options: [] }] }, control: '[data-workbench-select][aria-label="选项分组"]' },
])("选项就绪后才聚焦动态 $schema.kind 控件", async ({ schema, response, control }) => {
  const options = deferOptions();
  const wrapper = mount(SchemaNode, {
    props: { node: buildUiTree(object({ plain: text, target: schema })), modelValue: {} }, attachTo: document.body,
  });
  const previous = wrapper.get<HTMLTextAreaElement>("textarea").element;
  previous.focus();
  await wrapper.setProps({ focusPath: ["target"] });
  await flushPromises();
  expect(wrapper.find(control).exists()).toBe(false);
  expect(document.activeElement).toBe(previous);

  options.resolve(response);
  await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get(control).element));
});

it.each([remote, grouped])("动态 $kind 选项加载失败后结束等待并聚焦可用位置", async schema => {
  const options = deferOptions();
  const wrapper = mount(SchemaNode, {
    props: { node: buildUiTree(schema), modelValue: undefined, focusPath: [] }, attachTo: document.body,
  });
  await flushPromises();
  expect(document.activeElement).not.toBe(wrapper.element);

  options.reject(new Error("network error"));
  await vi.waitFor(() => expect(document.activeElement).toBe(schema.kind === "string" ? wrapper.get("textarea").element : wrapper.element));
});

it("主动移焦后，异步加载完成不会抢回焦点，重新请求仍然可用", async () => {
  const options = deferOptions();
  const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
  const wrapper = mount(SchemaNode, {
    props: { node: buildUiTree(object({ first: text, second: text, target: remote })), modelValue: {} }, attachTo: document.body,
  });
  const [first, second] = wrapper.findAll<HTMLTextAreaElement>("textarea");
  first!.element.focus();
  await wrapper.setProps({ focusPath: ["target"] });
  await flushPromises();
  expect(disconnect).not.toHaveBeenCalled();

  second!.element.focus();
  expect(disconnect).toHaveBeenCalledOnce();
  options.resolve({ options: ["Alpha"] });
  await flushPromises();
  expect(wrapper.find("[data-workbench-select]").exists()).toBe(true);
  expect(document.activeElement).toBe(second!.element);

  await wrapper.setProps({ focusPath: ["target"] });
  await flushPromises();
  expect(document.activeElement).toBe(wrapper.get("[data-workbench-select]").element);
});

it("替换请求、折叠分支和卸载均会断开异步等待", async () => {
  const options = deferOptions();
  const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
  const wrapper = mount(SchemaNode, {
    props: { node: buildUiTree(object({ plain: text, group: object({ target: remote }, "Group") })), modelValue: {} },
    attachTo: document.body,
  });
  await wrapper.setProps({ focusPath: ["group", "target"] });
  await flushPromises();
  const toggle = wrapper.get("button[aria-expanded]");
  expect(toggle.attributes("aria-expanded")).toBe("true");

  await wrapper.setProps({ focusPath: ["plain"] });
  await flushPromises();
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(wrapper.get("textarea").element);

  await wrapper.setProps({ focusPath: ["group", "target"] });
  await flushPromises();
  await toggle.trigger("click");
  expect(disconnect).toHaveBeenCalledTimes(2);
  expect(toggle.attributes("aria-expanded")).toBe("false");

  await wrapper.setProps({ focusPath: ["group", "target"] });
  await flushPromises();
  wrapper.unmount();
  expect(disconnect).toHaveBeenCalledTimes(3);
  options.resolve({ options: ["Alpha"] });
  await flushPromises();
});
