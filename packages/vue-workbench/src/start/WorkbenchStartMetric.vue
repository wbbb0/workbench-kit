<script setup lang="ts">
import WorkbenchMetric from "../primitives/WorkbenchMetric.vue";
import type { WorkbenchMetricProps } from "../primitives/metricTypes";

defineProps<WorkbenchMetricProps>();
</script>

<template>
  <WorkbenchMetric v-bind="$props" />
</template>

