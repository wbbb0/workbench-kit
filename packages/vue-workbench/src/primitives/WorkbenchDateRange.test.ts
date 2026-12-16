import { chooseSelect, openSelect } from "../../../../tests/selectInteractions";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import WorkbenchDateRange from "./WorkbenchDateRange.vue";
import { createDateRangePresets, type WorkbenchDateRangePreset } from "./dateRangeTypes";

describe("createDateRangePresets", () => {
  it("keeps the requested order and uses inclusive calendar days", () => {
    expect(createDateRangePresets({ today: "2024-03-01", presets: ["month", "today", "yesterday", "7d", "30d", "all"] })).toEqual([
      { key: "month", label: "本月", value: { start: "2024-03-01", end: "2024-03-01" } },
      { key: "today", label: "今日", value: { start: "2024-03-01", end: "2024-03-01" } },
      { key: "yesterday", label: "昨日", value: { start: "2024-02-29", end: "2024-02-29" } },
      { key: "7d", label: "近 7 天", value: { start: "2024-02-24", end: "2024-03-01" } },
      { key: "30d", label: "近 30 天", value: { start: "2024-02-01", end: "2024-03-01" } },
      { key: "all", label: "全部历史", value: null },
    ]);
    expect(createDateRangePresets({ today: "2026-01-02", presets: ["7d"] })[0]?.value)
      .toEqual({ start: "2025-12-27", end: "2026-01-02" });
  });
});

describe("WorkbenchDateRange", () => {
  it("emits a preset as a single closed date range", async () => {
    const old = { start: "2026-01-01", end: "2026-01-03" };
    const next = { start: "2026-01-10", end: "2026-01-10" };
    const presets: WorkbenchDateRangePreset[] = [
      { key: "week", label: "本周", value: old },
      { key: "day", label: "当日", value: next },
    ];
    const wrapper = mount(WorkbenchDateRange, {
      props: { modelValue: old, presets },
    });
    expect(wrapper.find('input[type="date"]').exists()).toBe(false);
    await chooseSelect(wrapper.get("[data-workbench-select]"), "preset:day");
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

  it("selects preset identities and applies custom dates even when the ranges coincide", async () => {
    const today = "2026-01-01";
    const modelValue = { start: today, end: today };
    const wrapper = mount(WorkbenchDateRange, {
      props: {
        modelValue,
        presets: createDateRangePresets({ today, presets: ["today", "month"] }),
        selection: { kind: "preset", key: "month" },
      },
    });

    const select = wrapper.get<HTMLButtonElement>("[data-workbench-select]");
    expect(select.element.value).toBe("preset:month");
    await chooseSelect(select, "preset:today");
    expect(wrapper.emitted("update:selection")).toEqual([[{ kind: "preset", key: "today" }]]);
    await wrapper.setProps({ selection: { kind: "preset", key: "today" } });
    await chooseSelect(select, "custom");
    const from = wrapper.get<HTMLInputElement>('input[type="date"]');
    expect(from.element.value).toBe(today);
    await from.trigger("keydown", { key: "Enter" });
    expect(wrapper.emitted("update:selection")).toEqual([
      [{ kind: "preset", key: "today" }],
      [{ kind: "custom", ...modelValue }],
    ]);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    await wrapper.setProps({ selection: { kind: "custom", ...modelValue } });
    expect(select.element.value).toBe("custom");
    expect(wrapper.get("button:not([data-workbench-select])").attributes("disabled")).toBeDefined();
  });

  it("shows an unbounded preset while the calendar date is unavailable", async () => {
    const wrapper = mount(WorkbenchDateRange, {
      props: {
        modelValue: { start: "", end: "" },
        presets: createDateRangePresets({ today: "", presets: ["7d", "all"] }),
        selection: { kind: "preset", key: "7d" },
        min: "2026-01-01",
        max: "2026-01-31",
      },
    });

    const select = wrapper.get<HTMLButtonElement>("[data-workbench-select]");
    const popup = await openSelect(select);
    expect(popup.querySelector<HTMLButtonElement>('[data-option-value="preset:7d"]')?.disabled).toBe(true);
    expect(popup.querySelector<HTMLButtonElement>('[data-option-value="preset:all"]')?.disabled).toBe(false);
    await chooseSelect(select, "preset:all");
    expect(wrapper.emitted("update:selection")).toEqual([[{ kind: "preset", key: "all" }]]);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    await wrapper.setProps({ selection: { kind: "preset", key: "all" } });
    expect(select.element.value).toBe("preset:all");
    expect(wrapper.find('input[type="date"]').exists()).toBe(false);
  });

  it("clears stale drafts when an external preset or custom selection changes", async () => {
    const today = "2026-01-07";
    const modelValue = { start: "2026-01-01", end: today };
    const wrapper = mount(WorkbenchDateRange, {
      props: {
        modelValue,
        presets: createDateRangePresets({ today, presets: ["7d", "month"] }),
        selection: { kind: "preset", key: "7d" },
      },
    });
    const select = wrapper.get<HTMLButtonElement>("[data-workbench-select]");
    expect(select.element.value).toBe("preset:7d");
    await chooseSelect(select, "custom");
    await wrapper.get('input[type="date"]').setValue("2025-12-31");
    await wrapper.setProps({ selection: { kind: "preset", key: "month" } });
    expect(select.element.value).toBe("preset:month");
    expect(wrapper.find('input[type="date"]').exists()).toBe(false);
    await chooseSelect(select, "custom");
    const from = wrapper.get<HTMLInputElement>('input[type="date"]');
    expect(from.element.value).toBe(modelValue.start);
    await wrapper.setProps({ selection: { kind: "custom", start: "2026-01-06", end: today } });
    expect(from.element.value).toBe("2026-01-06");
    expect(wrapper.emitted("update:selection")).toBeUndefined();
  });
});
