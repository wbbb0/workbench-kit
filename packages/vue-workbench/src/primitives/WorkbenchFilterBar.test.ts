import { mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import WorkbenchFilterBar from "./WorkbenchFilterBar.vue";
import { nextTick } from "vue";

const fields = [
  {
    key: "region",
    label: "地区",
    pinnedLabel: "全部地区",
    options: [{ value: "east", label: "东部" }],
  },
  {
    key: "status",
    label: "状态",
    options: [
      { value: "ok", label: "成功" },
      { value: "other", label: "其他" },
    ],
  },
];
const filters = [
  { key: "region", value: "east", label: "东部" },
  { key: "status", value: "ok", label: "成功" },
  { key: "detail", value: "7", label: "第 7 项" },
];
afterEach(() => {
  document.body.replaceChildren();
});
async function pick(label: string) {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>('[role="option"]'),
  ].find((b) => b.textContent!.trim().startsWith(label));
  expect(button).toBeTruthy();
  button!.click();
  await nextTick();
}
it("受控修改、移除与清除，固定项可单独重置，下钻条件可只读移除", async () => {
  const wrapper = mount(WorkbenchFilterBar, {
    attachTo: document.body,
    props: { fields, filters },
  });
  try {
    await wrapper.get('[aria-label="编辑筛选：状态 · 成功"]').trigger("click");
    await pick("其他");
    expect(wrapper.emitted("change")).toEqual([
      ["status", fields[1]!.options[1]],
    ]);
    expect(wrapper.text()).toContain("状态 · 成功");
    expect(wrapper.find('[aria-label^="编辑筛选：第"]').exists()).toBe(false);
    await wrapper.get('[aria-label="清除筛选：第 7 项"]').trigger("click");
    await wrapper.get('[aria-label="清除筛选"]').trigger("click");
    expect(wrapper.emitted("clear")).toHaveLength(1);
    await wrapper.get('[aria-label="地区：东部"]').trigger("click");
    document
      .querySelector<HTMLButtonElement>('[aria-label="全部地区"]')!
      .click();
    expect(wrapper.emitted("remove")).toEqual([["detail"], ["region"]]);
    await wrapper.setProps({ filters: filters.slice(0, 1) });
    expect(wrapper.find('[aria-label="清除筛选"]').exists()).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
it("选择条件后才加载，返回上层取消请求，关闭时保持原值", async () => {
  const loadOptions = vi.fn(
    (_input: { signal: AbortSignal }) => new Promise<never>(() => {}),
  );
  const wrapper = mount(WorkbenchFilterBar, {
    attachTo: document.body,
    props: {
      fields: [...fields, { key: "remote", label: "远程", loadOptions }],
      filters: [],
    },
  });
  try {
    await wrapper.get('[aria-label="添加筛选"]').trigger("click");
    expect(loadOptions).not.toHaveBeenCalled();
    await pick("远程");
    await nextTick();
    expect(loadOptions).toHaveBeenCalledTimes(1);
    document
      .querySelector<HTMLButtonElement>('[title="返回筛选条件"]')!
      .click();
    await nextTick();
    expect(loadOptions.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(wrapper.emitted("change")).toBeUndefined();
    await pick("状态");
    await pick("成功");
    expect(wrapper.emitted("change")).toEqual([
      ["status", fields[1]!.options[0]],
    ]);
  } finally {
    wrapper.unmount();
  }
});
