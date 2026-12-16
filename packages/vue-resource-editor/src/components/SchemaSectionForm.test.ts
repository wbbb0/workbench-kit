import { chooseSelect, openSelect } from "../../../../tests/selectInteractions";
import { mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import SchemaSectionForm from "./SchemaSectionForm.vue";
import SchemaField from "./SchemaField.vue";
import type { SchemaMeta } from "../types";
const leaf = (kind: string, extra: Partial<SchemaMeta> = {}): SchemaMeta => ({
  kind,
  optional: true,
  hasDefault: false,
  ...extra,
});
it("扁平分区合并对象标题、具名价格数组增删且错误路径一致", async () => {
  const schema = leaf("object", {
    title: "模型",
    fields: {
      limits: {
        schema: leaf("object", {
          title: "限制",
          fields: { output: { schema: leaf("number", { title: "最大输出" }) } },
        }),
      },
      pricing: {
        schema: leaf("array", {
          title: "价格",
          item: leaf("object", {
            fields: {
              currency: {
                schema: leaf("string", { title: "币种", optional: false }),
              },
              input: { schema: leaf("number", { title: "输入每百万" }) },
            },
          }),
        }),
      },
    },
  });
  const values = {
    limits: { output: 10 },
    pricing: [{ currency: "USD", input: 0 }],
  };
  const w = mount(SchemaSectionForm, {
    props: {
      schema,
      values,
      issues: [{ path: ["pricing", "0", "input"], message: "价格问题" }],
    },
  });
  expect(w.text()).toContain("限制");
  expect(w.text()).toContain("价格 / 第 1 项");
  expect(w.text()).toContain("价格问题");
  expect(
    w.findAllComponents(SchemaField).map((field) => field.props("modelValue")),
  ).toContain(0);
  await w
    .findAll("button")
    .find((button) => button.text() === "新增条目")!
    .trigger("click");
  expect(w.emitted("edit")?.at(-1)).toEqual([
    ["pricing"],
    [{ currency: "USD", input: 0 }, { currency: "" }],
  ]);
  await w
    .findAll("button")
    .find((button) => button.text() === "删除此项")!
    .trigger("click");
  expect(w.emitted("edit")?.at(-1)).toEqual([["pricing"], []]);
  expect(values.pricing).toHaveLength(1);
  w.unmount();
});
it("枚举集合中文标签区分未知和显式空集合，重置仅发路径；union显示真实分支", async () => {
  const schema = leaf("object", {
    fields: {
      modalities: {
        schema: leaf("enum-set", {
          title: "模态",
          values: ["text", "image"],
          valueLabels: { text: "文字", image: "图片" },
        }),
      },
      thinking: {
        schema: leaf("union", {
          title: "思考",
          discriminator: "mode",
          options: [
            leaf("object", {
              title: "关闭",
              fields: {
                mode: {
                  schema: leaf("literal", { value: "off", optional: false }),
                },
              },
            }),
            leaf("object", {
              title: "等级",
              fields: {
                mode: {
                  schema: leaf("literal", { value: "level", optional: false }),
                },
                level: { schema: leaf("enum", { values: ["low", "high"] }) },
              },
            }),
          ],
        }),
      },
    },
  });
  const values = { thinking: { mode: "level", level: "high" } };
  const w = mount(SchemaSectionForm, { props: { schema, values } });
  expect(w.text()).toContain("未知");
  expect(w.text()).toContain("文字");
  expect((w.findAll("[data-workbench-select]")[0]!.element as HTMLButtonElement).value).toBe(
    "1",
  );
  await w.get('input[value="text"]').setValue(true);
  expect(w.emitted("edit")?.at(-1)).toEqual([["modalities"], ["text"]]);
  await w.setProps({ values: { ...values, modalities: [] } });
  expect(w.text()).not.toContain("未知");
  await w
    .findAll("button")
    .find((button) => button.text() === "恢复默认")!
    .trigger("click");
  expect(w.emitted("reset")?.at(-1)).toEqual([["modalities"]]);
  await chooseSelect(w.findAll("[data-workbench-select]")[0]!, "0");
  expect(w.emitted("edit")?.at(-1)).toEqual([["thinking"], { mode: "off" }]);
  w.unmount();
});
it("非法数组草稿保留输入并显示路径错误，可显式重置，不渲染新增控件", async () => {
  const schema = leaf("object", {
    fields: {
      pricing: {
        schema: leaf("array", { title: "价格", item: leaf("string") }),
      },
    },
  });
  const values = { pricing: "尚未完成的输入" };
  const w = mount(SchemaSectionForm, { props: { schema, values } });
  expect(w.text()).toContain("值应为数组");
  expect(w.text()).not.toContain("新增条目");
  expect(w.get("[data-setting-path='[\"pricing\"]']").text()).toContain(
    "当前输入已保留",
  );
  await w.get("button").trigger("click");
  expect(w.emitted("reset")?.at(-1)).toEqual([["pricing"]]);
  expect(values.pricing).toBe("尚未完成的输入");
  w.unmount();
});

it("紧凑表单支持 toggleField、variantBy、preview 与秘密字段", async () => {
  const { defineBoolean, defineEnum, defineObject, defineOptional, defineString, defineVariantObject } = await import("@workbench-kit/schema");
  const schema = defineObject("根", {
    auth: defineObject(
      "认证",
      {
        enabled: defineBoolean("启用认证", true),
        username: defineString("用户名"),
        password: defineString("密码", undefined, { secret: true }),
      },
      {
        toggleField: "enabled",
        preview: (p) => p.ref("username"),
      },
    ),
    thinking: defineOptional(
      defineVariantObject(
        "思考",
        { mode: defineEnum("模式", ["off", "level"] as const) },
        {
          variantBy: "mode",
          variants: {
            off: { title: "关闭" },
            level: { title: "等级", fields: { level: defineEnum("等级", ["low", "high"] as const) } },
          },
        },
      ),
    ),
  });
  const w = mount(SchemaSectionForm, {
    props: {
      schema,
      values: { auth: { enabled: true, username: "alice" } },
      overrides: { auth: { username: "alice" } },
      secrets: { '["auth","password"]': true },
      secretInputs: {},
    },
  });
  expect(w.text()).toContain("alice");
  expect(w.find('input[autocomplete="off"]').exists()).toBe(true);
  await chooseSelect(w.get('[data-workbench-select]'), "level");
  expect(w.emitted("edit")?.at(-1)).toEqual([["thinking"], { mode: "level" }]);
  await w.setProps({ values: { auth: { enabled: false, username: "alice" } }, overrides: { auth: { enabled: false, username: "alice" } } });
  expect(w.find('[data-setting-path=\'["auth","username"]\']').exists()).toBe(false);
  w.unmount();

  const directSecretSchema = defineObject("直接模式密钥", {
    token: defineString("令牌", undefined, { secret: true }),
  });
  const directForm = mount(SchemaSectionForm, {
    props: {
      schema: directSecretSchema,
      values: { token: "plain-secret" },
      overrides: { token: "plain-secret" },
    },
  });
  await directForm.get("button").trigger("click");
  expect(directForm.emitted("reset")?.at(-1)).toEqual([["token"]]);
  directForm.unmount();
});

it("紧凑表单数组支持复制（剥离秘密字段）与拖拽调整顺序", async () => {
  const schema = leaf("object", {
    fields: {
      pricing: {
        schema: leaf("array", {
          title: "价格",
          item: leaf("object", {
            fields: {
              currency: { schema: leaf("string", { title: "币种" }) },
              token: { schema: leaf("string", { title: "凭据", secret: true }) },
            },
          }),
        }),
      },
    },
  });
  const values = {
    pricing: [
      { currency: "USD", token: "secret-1" },
      { currency: "EUR", token: "secret-2" },
    ],
  };
  const w = mount(SchemaSectionForm, { props: { schema, values } });
  try {
    await w
      .findAll("button")
      .find((button) => button.text() === "复制")!
      .trigger("click");
    expect(w.emitted("edit")?.at(-1)).toEqual([
      ["pricing"],
      [
        { currency: "USD", token: "secret-1" },
        { currency: "USD" },
        { currency: "EUR", token: "secret-2" },
      ],
    ]);

    const itemRows = w.findAll('[data-drag-index]');
    const group0 = itemRows.filter((row) => row.attributes("data-drag-index") === "0");
    const group1 = itemRows.filter((row) => row.attributes("data-drag-index") === "1");
    group0.forEach((row, i) =>
      vi.spyOn(row.element, "getBoundingClientRect").mockReturnValue({
        top: i * 30,
        bottom: i * 30 + 30,
        left: 0,
        right: 200,
        width: 200,
        height: 30,
        x: 0,
        y: i * 30,
        toJSON: () => ({}),
      }),
    );
    group1.forEach((row, i) =>
      vi.spyOn(row.element, "getBoundingClientRect").mockReturnValue({
        top: 90 + i * 30,
        bottom: 90 + i * 30 + 30,
        left: 0,
        right: 200,
        width: 200,
        height: 30,
        x: 0,
        y: 90 + i * 30,
        toJSON: () => ({}),
      }),
    );

    await w.findAll("[data-drag-handle]")[0]!.trigger("pointerdown", {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 10,
      clientY: 15,
    });
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 10, clientY: 150 }),
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, clientX: 10, clientY: 150 }),
    );
    expect(w.emitted("edit")?.at(-1)).toEqual([
      ["pricing"],
      [values.pricing[1], values.pricing[0]],
    ]);
  } finally {
    w.unmount();
  }
});

it("分区表单使用同一引用字段并派发数组项快捷操作的实际路径", async () => {
  const schema = leaf("object", {
    fields: { entries: { schema: leaf("array", { item: leaf("string", {
      reference: { path: ["catalog"], label: "目录" },
    }) }) } },
  });
  const path = ["entries", "0"];
  const wrapper = mount(SchemaSectionForm, {
    props: {
      schema,
      values: { entries: ["current"], catalog: { current: {} } },
      overrides: { entries: ["current"] },
      referenceOptions: { '["entries","*"]': [{ value: "current", label: "当前项" }] },
      referenceActions: field => field.join(".") === "entries.0" ? [{ id: "manage", label: "管理" }] : [],
    },
  });
  const trigger = wrapper.get("[data-workbench-select]");
  expect(trigger.text()).toBe("当前项");
  const popup = await openSelect(trigger);
  popup.querySelector<HTMLButtonElement>('[aria-label="管理"]')!.click();
  expect(wrapper.emitted("referenceAction")).toEqual([[path, "manage"]]);
  expect(wrapper.emitted("edit")).toBeUndefined();
  wrapper.unmount();
});

it("一次性创建表单可隐藏恢复默认操作，仍然按 schema 提交输入", async () => {
  const form = mount(SchemaSectionForm, {
    props: {
      schema: leaf("object", { fields: { name: { schema: leaf("string", { title: "名称" }) } } }),
      values: { name: "初始名称" }, showResetButtons: false,
    },
  });
  expect(form.text()).not.toContain("恢复默认");
  await form.get("input").setValue("新名称");
  expect(form.emitted("edit")?.at(-1)).toEqual([["name"], "新名称"]);
  await form.setProps({ showResetButtons: true });
  expect(form.text()).toContain("恢复默认");
  form.unmount();
});

it("枚举集合以默认项开始增减选择，显式空数组覆盖默认，重置后恢复默认", async () => {
  const schema = leaf("object", {
    fields: {
      modes: { schema: leaf("enum-set", {
        title: "模态", values: ["text", "image"], hasDefault: true, defaultValue: ["text"],
      }) },
    },
  });
  const w = mount(SchemaSectionForm, { props: { schema, values: {}, overrides: {} } });
  try {
    const text = w.get<HTMLInputElement>('input[value="text"]');
    expect(w.text()).not.toContain("未知");
    expect(text.element.checked).toBe(true);
    expect(w.emitted("edit")).toBeUndefined();
    await w.get('input[value="image"]').setValue(true);
    expect(w.emitted("edit")?.at(-1)).toEqual([["modes"], ["text", "image"]]);
    await w.setProps({ overrides: { modes: [] } });
    expect(text.element.checked).toBe(false);
    await w.setProps({ overrides: {} });
    expect(text.element.checked).toBe(true);
    await text.setValue(false);
    expect(w.emitted("edit")?.at(-1)).toEqual([["modes"], []]);
  } finally { w.unmount(); }
});
