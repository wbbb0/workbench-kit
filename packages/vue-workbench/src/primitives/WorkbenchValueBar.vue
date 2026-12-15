<script setup lang="ts">
import { computed } from "vue";
import type { WorkbenchMetricTone } from "./metricTypes";

const props = withDefaults(defineProps<{
  value: number | null;
  max: number;
  label?: string;
  tone?: WorkbenchMetricTone;
}>(), {
  label: "",
  tone: "info"
});

const ratio = computed(() => {
  if (props.value === 0) return 0;
  if (props.value === null || !Number.isFinite(props.value) || !Number.isFinite(props.max) || props.max <= 0) return null;
  return Math.min(1, Math.max(0, props.value / props.max));
});
</script>

<template>
  <div class="flex min-w-0 items-center gap-2">
    <span
      aria-hidden="true"
      class="flex h-1.5 min-w-0 flex-1 overflow-hidden rounded-full"
      :class="ratio === null ? 'border border-dashed border-border-default' : 'bg-surface-muted'"
    >
      <span
        v-if="ratio !== null"
        class="rounded-full"
        :class="{
          'bg-text-subtle': tone === 'neutral',
          'bg-info': tone === 'info',
          'bg-success': tone === 'success',
          'bg-warning': tone === 'warning',
          'bg-danger': tone === 'danger'
        }"
        :style="{ width: `${ratio * 100}%` }"
      />
    </span>
    <span v-if="label" class="shrink-0 tabular-nums">{{ label }}</span>
  </div>
</template>
