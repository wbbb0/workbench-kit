<script setup lang="ts">
import { defineAsyncComponent, defineComponent, h } from "vue";
import WorkbenchEmptyState from "./WorkbenchEmptyState.vue";
import type { WorkbenchChartKind, WorkbenchChartPoint, WorkbenchChartSeries, WorkbenchChartValueFormat } from "./chartTypes";

withDefaults(defineProps<{
  kind: WorkbenchChartKind;
  points: readonly WorkbenchChartPoint[];
  series: readonly WorkbenchChartSeries[];
  label: string;
  selectedKey?: string | null;
  formatValue?: WorkbenchChartValueFormat;
  height?: number;
  emptyMessage?: string;
}>(), {
  selectedKey: null,
  height: 216,
  emptyMessage: "暂无数据"
});

defineEmits<{
  "select-point": [key: string];
}>();

const ChartSurface = defineAsyncComponent({
  loader: () => import("./WorkbenchChartSurface.vue"),
  delay: 0,
  suspensible: false,
  loadingComponent: defineComponent({
    render: () => h(WorkbenchEmptyState, { message: "正在加载图表…", role: "status", class: "workbench-chart-placeholder" })
  }),
  errorComponent: defineComponent({
    render: () => h(WorkbenchEmptyState, { message: "无法加载图表", role: "status", class: "workbench-chart-placeholder" })
  })
});
</script>

<template>
  <figure class="min-w-0" :aria-label="label" :style="{ '--workbench-chart-height': `${height}px` }">
    <slot>
      <WorkbenchEmptyState v-if="!points.length || !series.length" class="py-8" :message="emptyMessage" />
      <ChartSurface
        v-else
        :kind="kind"
        :points="points"
        :series="series"
        :selected-key="selectedKey"
        :format-value="formatValue"
        :height="height"
        @select-point="$emit('select-point', $event)"
      />
    </slot>
  </figure>
</template>

<style scoped>
.workbench-chart-placeholder { min-height: var(--workbench-chart-height); }
</style>
