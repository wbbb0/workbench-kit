import { mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import SchemaNode from "./SchemaNode.vue";
import type { UiNode, EditorNodeActions } from "../types";
const field: UiNode = { kind: "field", schema: { kind: "string", optional: true, hasDefault: false } };
const group: UiNode = { kind: "group", schema: { kind: "object", optional: false, hasDefault: false }, children: { name: { field: { schema: field.schema }, node: field } } };
const record: UiNode = { kind: "record", schema: { kind: "record", optional: false, hasDefault: false }, key: field, value: group };
it("递归节点操作获得精确路径与当前草稿，保留内置操作且不改值", async () => {
  const clicked = vi.fn();
  const nodeActions: EditorNodeActions = context => context.path.join(".") === "one" ? [{ key: "probe", icon: "play", title: "测试", label: "测试能力", onClick: () => clicked(context.value) }] : [];
  const value = { one: { name: "draft" } };
  const wrapper = mount(SchemaNode, { props: { node: record, modelValue: value, nodeActions } });
  const button = wrapper.find('button[title="测试"]');
  expect(button.text()).toContain("测试能力");
  expect(wrapper.find('button[title="重命名"]').exists()).toBe(true);
  await button.trigger("click");
  expect(clicked).toHaveBeenCalledWith(value.one);
  expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  wrapper.unmount();
});
it("禁用或只读节点不能执行注入操作，未注入时行为不变", async () => {
  for (const disabled of [true, false]) {
    const clicked = vi.fn();
    const wrapper = mount(SchemaNode, { props: { node: group, modelValue: {}, disabled, readOnly: !disabled, nodeActions: () => [{ key: "probe", icon: "play", title: "测试", onClick: clicked }] } });
    expect((wrapper.find('button[title="测试"]').element as HTMLButtonElement).disabled).toBe(true);
    await wrapper.find('button[title="测试"]').trigger("click");
    expect(clicked).not.toHaveBeenCalled();
    wrapper.unmount();
  }
  const wrapper = mount(SchemaNode, { props: { node: record, modelValue: { one: {} } } });
  expect(wrapper.find('button[title="测试"]').exists()).toBe(false);
  wrapper.unmount();
});

it("树形编辑器字典按名称排序、无排序按钮且复制剥离秘密字段；数组支持拖拽排序", async () => {
  const secretField: UiNode = { kind: "field", schema: { kind: "string", optional: true, hasDefault: false, secret: true } };
  const secretGroup: UiNode = {
    kind: "group",
    schema: {
      kind: "object",
      optional: false,
      hasDefault: false,
      fields: {
        name: { schema: field.schema },
        secret: { schema: secretField.schema },
      },
    },
    children: {
      name: { field: { schema: field.schema }, node: field },
      secret: { field: { schema: secretField.schema }, node: secretField },
    },
  };
  const sortedRecord: UiNode = {
    kind: "record",
    schema: { kind: "record", optional: false, hasDefault: false, recordValue: secretGroup.schema },
    key: field,
    value: secretGroup,
  };
  const r = mount(SchemaNode, {
    props: {
      node: sortedRecord,
      modelValue: {
        beta: { name: "B", secret: "sb" },
        alpha: { name: "A", secret: "sa" },
      },
    },
  });
  try {
    expect(r.find('button[title="上移"]').exists()).toBe(false);
    expect(r.find('button[title="下移"]').exists()).toBe(false);
    expect(r.text().indexOf("alpha")).toBeGreaterThan(-1);
    expect(r.text().indexOf("alpha")).toBeLessThan(r.text().indexOf("beta"));
    await r.find('button[title="复制"]').trigger("click");
    expect(r.emitted("update:modelValue")?.at(-1)).toEqual([
      {
        beta: { name: "B", secret: "sb" },
        alpha: { name: "A", secret: "sa" },
        alpha_copy: { name: "A" },
      },
    ]);
  } finally {
    r.unmount();
  }

  const arr: UiNode = {
    kind: "array",
    schema: { kind: "array", optional: false, hasDefault: false, item: field.schema },
    item: field,
  };
  const a = mount(SchemaNode, { props: { node: arr, modelValue: ["first", "second"] } });
  try {
    const items = a.findAll("[data-drag-index]");
    items.forEach((el, idx) => {
      vi.spyOn(el.element, "getBoundingClientRect").mockReturnValue({
        top: idx * 32,
        bottom: idx * 32 + 32,
        left: 0,
        right: 200,
        width: 200,
        height: 32,
        x: 0,
        y: idx * 32,
        toJSON: () => ({}),
      });
    });
    await a.findAll("[data-drag-handle]")[0]!.trigger("pointerdown", {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 10,
      clientY: 16,
    });
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 10, clientY: 56 }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 10, clientY: 56 }));
    expect(a.emitted("update:modelValue")?.at(-1)).toEqual([["second", "first"]]);
  } finally {
    a.unmount();
  }
});
