<script setup lang="ts">
import { computed } from "vue";
import type { FileWorkspaceDrag } from "./composables/useFileWorkspaceDrag.js";

const props = defineProps<{ drag?: FileWorkspaceDrag; owner: HTMLElement | null }>();
const hint = computed(() => props.drag?.feedback(props.owner));
const position = computed(() => {
  if (!hint.value) return {};
  const { x, y } = hint.value;
  const leftSpace = x - 22;
  const rightSpace = window.innerWidth - x - 22;
  const showOnLeft = rightSpace < 300 && leftSpace > rightSpace;
  const horizontal = showOnLeft ? { right: `${window.innerWidth - x + 14}px` } : { left: `${x + 14}px` };
  const vertical = y > window.innerHeight - 72 ? { bottom: `${Math.max(8, window.innerHeight - y + 16)}px` } : { top: `${Math.max(8, y + 18)}px` };
  const maxWidth = `${Math.max(0, Math.min(300, showOnLeft ? leftSpace : rightSpace))}px`;
  return { ...horizontal, ...vertical, maxWidth };
});
</script>

<template>
  <Teleport v-if="hint" to="body">
    <div class="file-workspace-drop-hint" :style="position" role="status">
      <strong>{{ hint.action }}</strong>
      <span>{{ hint.path }}</span>
    </div>
  </Teleport>
</template>

<style scoped>
.file-workspace-drop-hint {
  position: fixed;
  z-index: 2147483647;
  pointer-events: none;
  max-width: min(300px, calc(100vw - 36px));
  padding: 0.375rem 0.625rem;
  border: 1px solid var(--accent, #6789c6);
  border-radius: 0.375rem;
  color: var(--text-primary, #1a202c);
  background: var(--surface-panel, #fff);
  box-shadow: 0 3px 12px #0002;
  font-size: 0.8125rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.file-workspace-drop-hint strong {
  margin-inline-end: 0.5rem;
  color: var(--accent, #496ca6);
  font-weight: 600;
}
</style>
