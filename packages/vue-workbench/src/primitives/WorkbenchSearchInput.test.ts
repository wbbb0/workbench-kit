import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkbenchSearchInput from "./WorkbenchSearchInput.vue";

afterEach(() => vi.useRealTimers());

describe("WorkbenchSearchInput", () => {
  it("合并输入，在回车时立即提交，清空时取消待发查询", async () => {
    vi.useFakeTimers();
    const wrapper = mount(WorkbenchSearchInput, { props: { modelValue: "" } });
    const input = wrapper.get("input");
    await input.setValue("北");
    await wrapper.setProps({ modelValue: "北" });
    await input.setValue("北京");
    await wrapper.setProps({ modelValue: "北京" });
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.emitted("search")).toEqual([["北京"]]);

    await input.setValue("上海");
    await wrapper.setProps({ modelValue: "上海" });
    await input.trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("submit")).toEqual([["上海"]]);
    await input.setValue("深圳");
    await wrapper.setProps({ modelValue: "深圳" });
    await wrapper.get("button").trigger("click");
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.emitted("search")).toEqual([["北京"], ["上海"], [""]]);
    expect(wrapper.emitted("clear")).toHaveLength(1);
    wrapper.unmount();
  });

  it("只有 IME 组字结束后才提交搜索", async () => {
    vi.useFakeTimers();
    const wrapper = mount(WorkbenchSearchInput);
    const input = wrapper.get("input");
    await input.trigger("compositionstart");
    input.element.value = "zhong";
    await input.trigger("input");
    await input.trigger("keydown", { key: "Enter" });
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    expect(wrapper.emitted("submit")).toBeUndefined();

    input.element.value = "中";
    await input.trigger("compositionend");
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.emitted("update:modelValue")).toEqual([["中"]]);
    expect(wrapper.emitted("search")).toEqual([["中"]]);
    wrapper.unmount();
  });
});
