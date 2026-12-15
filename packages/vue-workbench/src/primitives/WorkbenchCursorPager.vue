<script setup lang="ts">
import WorkbenchButton from "./WorkbenchButton.vue";

withDefaults(defineProps<{
  hasPrevious: boolean;
  hasNext: boolean;
  loading?: boolean;
  pageLabel?: string;
}>(), {
  loading: false,
  pageLabel: ""
});

defineEmits<{
  previous: [];
  next: [];
}>();
</script>

<template>
  <nav class="flex flex-wrap items-center justify-end gap-2 text-small" aria-label="分页" :aria-busy="loading">
    <WorkbenchButton label="上一页" size="sm" :disabled="loading || !hasPrevious" @click="$emit('previous')" />
    <span v-if="pageLabel" class="tabular-nums text-text-muted" aria-live="polite">{{ pageLabel }}</span>
    <WorkbenchButton label="下一页" size="sm" :disabled="loading || !hasNext" @click="$emit('next')" />
  </nav>
</template>
