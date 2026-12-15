import { createApp, h, ref } from "vue";
import { WorkbenchChart, WorkbenchMetric } from "../../packages/vue/src/index.ts";
import "../../packages/vue/src/themes/neutral.css";

const data = [
  { key: "a", label: "12月1日", values: { current: 12, previous: 8 } },
  { key: "b", label: "12月2日", values: { current: null, previous: 15 }, detail: "费率未知" },
  { key: "c", label: "12月3日", values: { current: 3, previous: 0 } }
];
const series = [
  { key: "current", label: "本期" },
  { key: "previous", label: "前期" }
];

createApp({
  setup() {
    const mode = ref("settings");
    const selected = ref(null);
    const modes = ["settings", "slot", "empty", "grouped-bar", "stacked-bar", "line"];
    return () => h("main", { id: "stage" }, [
      ...modes.map((value) => h("button", { onClick: () => { mode.value = value; } }, value)),
      mode.value === "settings"
        ? h(WorkbenchMetric, { label: "普通设置", value: 0 })
        : h(WorkbenchChart, {
          kind: mode.value === "empty" || mode.value === "slot" ? "grouped-bar" : mode.value,
          points: mode.value === "empty" ? [] : data,
          series,
          label: "费用趋势",
          selectedKey: selected.value,
          onSelectPoint: (key) => { selected.value = key; }
        }, mode.value === "slot" ? { default: () => "自定义图表" } : undefined)
    ]);
  }
}).mount("#app");
