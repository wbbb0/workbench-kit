<script setup lang="ts">
import type { Component } from "vue";
import { ChevronRight, ExternalLink, Info } from "lucide-vue-next";
import WorkbenchIconButton from "../primitives/WorkbenchIconButton.vue";
import type { MessageLabels } from "./labels";
defineProps<{
  label: string;
  labels: MessageLabels;
  expanded: boolean;
  detailTrigger?: "row" | "button";
  showDetail?: boolean;
  detailLabel?: string;
  icon?: Component;
  state?: string;
  danger?: boolean;
}>();
const emit = defineEmits<{ toggle: []; detail: [] }>();
</script>
<template>
  <header
    class="flex min-w-0 items-center gap-2 bg-surface-muted/40 px-3 py-1 text-xs text-text-muted"
    :class="expanded ? 'border-b border-border-default' : ''"
  >
    <button
      type="button"
      class="flex min-w-0 flex-1 items-center gap-2 text-left"
      :title="label"
      :aria-label="expanded ? labels.collapse(label) : labels.expand(label)"
      :aria-expanded="expanded"
      @click="emit('toggle')"
    >
      <ChevronRight
        :size="12"
        class="shrink-0"
        :class="expanded ? 'rotate-90' : ''"
        aria-hidden="true"
      />
      <component
        v-if="icon"
        :is="icon"
        :size="15"
        class="shrink-0"
        aria-hidden="true"
      />
      <span class="truncate leading-6 font-medium">{{ label }}</span>
    </button>
    <span v-if="state" class="shrink-0" :class="danger ? 'text-danger' : ''">{{
      state
    }}</span>
    <WorkbenchIconButton
      v-if="detailTrigger === 'button' && showDetail !== false"
      :icon="Info"
      variant="secondary"
      size="sm"
      class="shrink-0"
      :title="detailLabel ?? labels.headingDetail(label)"
      @click="emit('detail')"
    />
    <button
      v-else-if="detailTrigger !== 'button' && showDetail !== false"
      type="button"
      class="flex size-6 shrink-0 items-center justify-center"
      :aria-label="detailLabel ?? labels.headingDetail(label)"
      :title="detailLabel ?? labels.fullDetail"
      @click="emit('detail')"
    >
      <ExternalLink :size="13" aria-hidden="true" />
    </button>
  </header>
</template>
