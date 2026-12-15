<script setup lang="ts">
import { noticePresentation, type WorkbenchNoticeLevel } from "../noticePresentation.js";

/** 仅供需要在容器顶部持续醒目的状态使用。运行时异常与操作反馈优先使用 useWorkbenchToasts()。 */
withDefaults(defineProps<{ level?: WorkbenchNoticeLevel }>(), { level: "warning" });
</script>

<template>
  <aside
    class="@container sticky top-0 z-10 min-w-0 shrink-0 bg-surface-panel"
    role="status"
    aria-atomic="true"
  >
    <div
      class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-1 text-small"
      :class="noticePresentation[level].tone"
    >
      <div class="flex min-w-0 flex-1 basis-32 items-center gap-2">
        <component :is="noticePresentation[level].icon" :size="15" class="shrink-0" aria-hidden="true" />
        <div class="min-w-0 wrap-anywhere"><slot /></div>
      </div>
      <div v-if="$slots.actions" class="flex min-w-0 flex-wrap items-center gap-2">
        <slot name="actions" />
      </div>
    </div>
  </aside>
</template>
