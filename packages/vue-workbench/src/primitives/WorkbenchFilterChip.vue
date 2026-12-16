<script setup lang="ts">
import { X } from "@lucide/vue";

defineProps<{
  label: string;
  editable?: boolean;
  removeLabel?: string;
}>();
defineEmits<{ edit: [event: MouseEvent]; remove: [] }>();
</script>

<template>
  <span
    class="inline-flex min-w-0 max-w-full items-stretch rounded-md border border-border-strong bg-surface-input text-small"
  >
    <button
      v-if="editable"
      type="button"
      class="min-w-0 truncate rounded-l-md px-2 hover:bg-surface-hover"
      :aria-label="'编辑筛选：' + label"
      :title="label"
      aria-haspopup="dialog"
      @click="$emit('edit', $event)"
    >
      {{ label }}
    </button>
    <span v-else class="min-w-0 self-center truncate px-2" :title="label">{{
      label
    }}</span>
    <button
      type="button"
      class="flex size-7 shrink-0 items-center justify-center rounded-r-md text-text-secondary hover:bg-surface-hover hover:text-text-primary"
      :aria-label="removeLabel || '清除筛选：' + label"
      @click="$emit('remove')"
    >
      <X :size="14" aria-hidden="true" />
    </button>
  </span>
</template>
