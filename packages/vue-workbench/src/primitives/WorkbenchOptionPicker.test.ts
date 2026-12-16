import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkbenchOptionLoader } from "./optionPickerTypes.js";
import WorkbenchOptionPicker from "./WorkbenchOptionPicker.vue";

afterEach(() => vi.useRealTimers());

describe("WorkbenchOptionPicker", () => {
  it("按分组展示，受控切换多选，并回显当前搜索结果之外的已选项", async () => {
    const wrapper = mount(WorkbenchOptionPicker, {
      props: {
        options: [
          { value: "ho", label: "黄河", group: "河流", description: "北方" },
          { value: "ya", label: "长江", group: "河流" },
        ],
        selectedOptions: [{ value: "missing", label: "已加载记录" }],
        modelValue: ["missing"],
        searchable: true,
      },
      slots: { option: "<template #option='{ option }'><span>{{ option.label }}</span></template>" },
    });

    await wrapper.get("input").setValue("北方");
    expect(wrapper.findAll("[role='group']").map(group => group.attributes("aria-label"))).toEqual(["河流", "已选"]);
    const rows = wrapper.findAll("[role='option']");
    expect(rows.map(row => row.text())).toEqual(["黄河", "已加载记录"]);
    await rows[0]?.trigger("click");
    expect(wrapper.emitted("update:modelValue")).toEqual([[["missing", "ho"]]]);
    expect(wrapper.emitted("select")?.[0]?.[0]).toMatchObject({ value: "ho" });
    expect(rows[0]?.attributes("aria-selected")).toBe("false");
    await wrapper.setProps({ modelValue: ["missing", "ho"] });
    await rows[1]?.trigger("click");
    expect(wrapper.emitted("update:modelValue")?.[1]).toEqual([["ho"]]);
    wrapper.unmount();
  });

  it("键盘从搜索进入列表并跳过禁用项", async () => {
    const wrapper = mount(WorkbenchOptionPicker, {
      attachTo: document.body,
      props: {
        options: [
          { value: "a", label: "甲" },
          { value: "b", label: "乙", disabled: true },
          { value: "c", label: "丙" },
        ],
        searchable: true,
        autofocus: true,
      },
    });
    const input = wrapper.get("input");
    const rows = wrapper.findAll<HTMLButtonElement>("button[role='option']");
    expect(document.activeElement).toBe(input.element);
    await input.trigger("keydown", { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[0]?.element);
    await rows[0]?.trigger("keydown", { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[2]?.element);
    rows[2]?.element.click();
    expect(wrapper.emitted("update:modelValue")).toEqual([["c"]]);
    wrapper.unmount();
  });

  it("可续载空页和重试，在查询变化时保留已选项的标签", async () => {
    vi.useFakeTimers();
    const load = vi.fn<WorkbenchOptionLoader>()
      .mockResolvedValueOnce({ items: [], nextCursor: "next" })
      .mockRejectedValueOnce(new Error("temporary"))
      .mockResolvedValueOnce({ items: [{ value: "a", label: "甲" }] })
      .mockResolvedValueOnce({ items: [] });
    const wrapper = mount(WorkbenchOptionPicker, {
      props: { loadOptions: load, searchable: true, modelValue: "a" },
    });
    await flushPromises();
    await wrapper.get("button[aria-label='加载更多']").trigger("click");
    await flushPromises();
    expect(wrapper.get("[role='status']").text()).toBe("选项加载失败");
    await wrapper.get("button[aria-label='重试']").trigger("click");
    await flushPromises();
    expect(wrapper.get("[role='option']").text()).toBe("甲");
    await wrapper.get("input").setValue("乙");
    await vi.advanceTimersByTimeAsync(300);
    expect(load.mock.calls[3]?.[0].query).toBe("乙");
    await flushPromises();
    expect(wrapper.get("[role='option']").text()).toBe("甲");
    expect(wrapper.get("[role='status']").text()).toBe("未找到匹配的选项");
    wrapper.unmount();
  });
});
