import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import WorkbenchDateRange from "./WorkbenchDateRange.vue";

describe("WorkbenchDateRange", () => {
  it("emits a preset as a single closed date range", async () => {
    const old = { start: "2026-01-01", end: "2026-01-03" };
    const next = { start: "2026-01-10", end: "2026-01-10" };
    const wrapper = mount(WorkbenchDateRange, {
      props: {
        modelValue: old,
        presets: [{ key: "week", label: "本周", value: old }, { key: "day", label: "当日", value: next }]
      }
    });
    expect(wrapper.find('input[type="date"]').exists()).toBe(false);
    await wrapper.get("select").setValue("preset:day");
    expect(wrapper.emitted("update:modelValue")).toEqual([[next]]);
  });

  it("keeps an invalid date draft local and applies a coherent range", async () => {
    const wrapper = mount(WorkbenchDateRange, {
      props: { modelValue: { start: "2026-01-01", end: "2026-01-03" }, min: "2026-01-01", max: "2026-01-31" }
    });
    const [from, to] = wrapper.findAll<HTMLInputElement>('input[type="date"]');
    const apply = wrapper.get("button");
    await from!.setValue("2026-01-05");
    expect(apply.attributes("disabled")).toBeDefined();
    await to!.setValue("2026-02-01");
    expect(apply.attributes("disabled")).toBeDefined();
    await to!.setValue("2026-01-08");
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    await apply.trigger("click");
    expect(wrapper.emitted("update:modelValue")).toEqual([[{ start: "2026-01-05", end: "2026-01-08" }]]);
  });
});
