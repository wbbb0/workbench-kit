<script setup lang="ts">
import { computed, ref, shallowRef, type CSSProperties } from "vue";
import VisXYContainer from "@unovis/vue/containers/xy-container";
import VisAxis from "@unovis/vue/components/axis";
import VisGroupedBar from "@unovis/vue/components/grouped-bar";
import VisStackedBar from "@unovis/vue/components/stacked-bar";
import VisLine from "@unovis/vue/components/line";
import VisScatter from "@unovis/vue/components/scatter";
import type { WorkbenchChartKind, WorkbenchChartPoint, WorkbenchChartSeries, WorkbenchChartValueFormat } from "./chartTypes";

const props = defineProps<{
  kind: WorkbenchChartKind;
  points: readonly WorkbenchChartPoint[];
  series: readonly WorkbenchChartSeries[];
  selectedKey: string | null;
  formatValue?: WorkbenchChartValueFormat;
  height: number;
}>();

const emit = defineEmits<{
  "select-point": [key: string];
}>();

const colors = ["var(--accent)", "var(--text-muted)", "var(--success)", "var(--warning)", "var(--danger)", "var(--info)"];
const numberFormat = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 });
const axisNumberFormat = new Intl.NumberFormat(undefined, { notation: "compact", maximumSignificantDigits: 3 });
const margin = { top: 10, right: 10, bottom: 6, left: 6 };

const hoverKey = ref<string | null>(null);
const focusKey = ref<string | null>(null);
const visitedKey = ref<string | null>(null);
const plotStyle = shallowRef<CSSProperties>();
const hitTargets = ref<HTMLElement | null>(null);

const data = computed(() => props.points.map((point, index) => ({ point, index })));
type Datum = (typeof data.value)[number];

const series = computed(() => props.series.map((entry, index) => ({
  ...entry,
  color: entry.color ?? colors[index % colors.length]
})));
const pointIndices = computed(() => new Map(props.points.map((point, index) => [point.key, index])));
const activeIndex = computed(() => pointIndices.value.get(hoverKey.value ?? focusKey.value ?? "") ?? -1);
const activePoint = computed(() => props.points[activeIndex.value]);
const tabStop = computed(() => pointIndices.value.get(visitedKey.value ?? "")
  ?? pointIndices.value.get(props.selectedKey ?? "") ?? 0);
const xDomain = computed<[number, number]>(() => [-0.5, props.points.length - 0.5]);
const ticks = computed(() => data.value.map((row) => row.index));
const seriesKeys = computed(() => series.value.map((entry) => entry.key));
const yAccessors = computed(() => series.value.map((entry) => (row: Datum) => pointValue(row.point, entry.key)));
const x = (row: Datum) => row.index;
const rowKey = (row: Datum) => row.point.key;
const barColor = (_row: Datum, index: number) => series.value[index]?.color;

function pointValue(point: WorkbenchChartPoint, key: string) {
  const value = point.values[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function valueText(point: WorkbenchChartPoint, entry: WorkbenchChartSeries) {
  const value = pointValue(point, entry.key);
  return value === undefined ? "—" : (props.formatValue?.(value, entry, point) ?? numberFormat.format(value));
}

function accessiblePointLabel(point: WorkbenchChartPoint) {
  return [point.label, ...series.value.map((entry) => `${entry.label} ${valueText(point, entry)}`), point.detail].filter(Boolean).join("，");
}

function formatXTick(value: number | Date) {
  return props.points[Number(value)]?.label ?? "";
}

function formatYTick(value: number | Date) {
  const number = Number(value);
  const first = series.value[0];
  return (first && props.formatValue?.(number, first)) ?? axisNumberFormat.format(number);
}

function focusPoint(point: WorkbenchChartPoint) {
  visitedKey.value = point.key;
  focusKey.value = point.key;
}

function onPointKeys(event: KeyboardEvent, index: number) {
  const last = props.points.length - 1;
  const candidates: Record<string, number> = { ArrowLeft: Math.max(0, index - 1), ArrowRight: Math.min(last, index + 1), Home: 0, End: last };
  const next = Object.hasOwn(candidates, event.key) ? candidates[event.key] : undefined;
  if (next === undefined) return;
  event.preventDefault();
  hitTargets.value?.querySelectorAll("button")[next]?.focus();
}

type Spacing = { top?: number; right?: number; bottom?: number; left?: number };

function positionTargets(_svg: SVGSVGElement, margin: Spacing, bleed: Spacing) {
  const bounds: CSSProperties = {
    top: `${(margin.top ?? 0) + (bleed.top ?? 0)}px`,
    right: `${(margin.right ?? 0) + (bleed.right ?? 0)}px`,
    bottom: `${margin.bottom ?? 0}px`,
    left: `${(margin.left ?? 0) + (bleed.left ?? 0)}px`,
    gridTemplateColumns: `repeat(${props.points.length}, minmax(0, 1fr))`
  };
  if (Object.entries(bounds).some(([key, value]) => plotStyle.value?.[key as keyof CSSProperties] !== value)) {
    plotStyle.value = bounds;
  }
}
</script>

<template>
  <div class="workbench-chart">
    <ul class="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-small text-text-muted">
      <li v-for="entry in series" :key="entry.key" class="inline-flex items-center gap-1.5">
        <span class="size-2 rounded-sm" :style="{ backgroundColor: entry.color }" aria-hidden="true" />
        {{ entry.label }}
      </li>
    </ul>
    <div class="workbench-chart__plot" :style="{ height: `${height}px` }">
      <VisXYContainer
        :key="kind"
        class="workbench-chart__canvas"
        aria-hidden="true"
        :data="data"
        :duration="0"
        :margin="margin"
        :x-domain="xDomain"
        :auto-margin="true"
        :on-render-complete="positionTargets"
      >
        <VisGroupedBar
          v-if="kind === 'grouped-bar'"
          :x="x" :y="yAccessors" :id="rowKey" :color="barColor" :color-keys="seriesKeys"
          :group-padding="0.18" :bar-padding="0.08" :group-max-width="64" :bar-min-height="0"
        />
        <VisStackedBar
          v-else-if="kind === 'stacked-bar'"
          :x="x" :y="yAccessors" :id="rowKey" :color="barColor" :color-keys="seriesKeys"
          :bar-padding="0.24" :bar-max-width="48"
        />
        <template v-else>
          <VisLine :x="x" :y="yAccessors" :color="barColor" :color-keys="seriesKeys" />
          <VisScatter :x="x" :y="yAccessors" :id="rowKey" :color="barColor" :color-keys="seriesKeys" :size="5" />
        </template>
        <VisAxis
          type="x"
          :grid-line="false"
          :tick-line="false"
          :tick-values="ticks"
          :tick-format="formatXTick"
          :tick-padding="5"
          :tick-text-adaptive-sets="true"
        />
        <VisAxis type="y" :domain-line="false" :tick-line="false" :num-ticks="4" :tick-format="formatYTick" />
      </VisXYContainer>

      <div v-if="plotStyle" ref="hitTargets" class="workbench-chart__targets" :style="plotStyle">
        <button
          v-for="(point, index) in points"
          :key="point.key"
          type="button"
          class="workbench-chart__target"
          :aria-label="accessiblePointLabel(point)"
          :aria-pressed="point.key === selectedKey"
          :tabindex="index === tabStop ? 0 : -1"
          @pointerenter="hoverKey = point.key"
          @pointerleave="hoverKey = null"
          @focus="focusPoint(point)"
          @blur="focusKey = null"
          @keydown="onPointKeys($event, index)"
          @click="emit('select-point', point.key)"
        />
      </div>

      <div
        v-if="activePoint"
        class="workbench-chart__tooltip rounded-md border border-border-default bg-surface-elevated p-2 text-small text-text-primary shadow-lg"
        :class="activeIndex < points.length / 2 ? 'right-2' : 'left-2'"
        aria-hidden="true"
      >
        <strong class="block">{{ activePoint.label }}</strong>
        <dl class="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 tabular-nums">
          <template v-for="entry in series" :key="entry.key">
            <dt class="text-text-muted">{{ entry.label }}</dt>
            <dd class="text-right">{{ valueText(activePoint, entry) }}</dd>
          </template>
        </dl>
        <div v-if="activePoint.detail" class="mt-1 text-text-muted">{{ activePoint.detail }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.workbench-chart {
  --vis-axis-grid-color: var(--border-subtle);
  --vis-axis-domain-color: var(--border-default);
  --vis-axis-tick-color: var(--border-default);
  --vis-axis-tick-label-color: var(--text-muted);
  --vis-axis-tick-label-font-size: 11px;
  --vis-axis-font-family: inherit;
}

.workbench-chart__plot {
  position: relative;
  min-width: 0;
}

.workbench-chart__canvas { height: 100%; }

.workbench-chart__targets {
  position: absolute;
  display: grid;
}

.workbench-chart__target {
  min-width: 0;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.workbench-chart__target[aria-pressed="true"],
.workbench-chart__target:hover {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.workbench-chart__target:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.workbench-chart__tooltip {
  position: absolute;
  top: 0.5rem;
  max-width: calc(100% - 1rem);
  overflow-wrap: anywhere;
  pointer-events: none;
}
</style>
