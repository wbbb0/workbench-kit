<script setup lang="ts">
import type { WorkbenchMetricProps } from "./metricTypes";

withDefaults(defineProps<WorkbenchMetricProps>(), {
  detail: "",
  tone: "neutral"
});
</script>

<template>
  <div class="min-w-0 rounded-md border border-border-subtle bg-surface-input p-3">
    <div class="flex items-center justify-between gap-3">
      <span class="truncate text-small text-text-muted">{{ label }}</span>
      <span
        class="size-2 shrink-0 rounded-full"
        :class="{
          'bg-text-subtle': tone === 'neutral',
          'bg-info': tone === 'info',
          'bg-success': tone === 'success',
          'bg-warning': tone === 'warning',
          'bg-danger': tone === 'danger'
        }"
        aria-hidden="true"
      />
    </div>
    <div class="mt-2 text-lg font-semibold tabular-nums text-text-primary" :class="{ truncate: !$slots.value }">
      <slot name="value">{{ value }}</slot>
    </div>
    <div v-if="detail || $slots.detail" class="mt-1 truncate text-small text-text-subtle">
      <slot name="detail">{{ detail }}</slot>
    </div>
  </div>
</template>
