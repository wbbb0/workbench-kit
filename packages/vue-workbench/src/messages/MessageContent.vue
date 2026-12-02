<script setup lang="ts">
import { computed, reactive } from "vue";
import type { MessagePart } from "./types";
import { File, Folder } from "lucide-vue-next";
import { useMarkdownRenderer } from "./useMarkdownRenderer";
import { resolveMessageLabels, type MessageLabels } from "./labels";
const props = defineProps<{
  parts: MessagePart[];
  compact?: boolean;
  labels?: Partial<MessageLabels>;
}>();
const labels = computed(() => resolveMessageLabels(props.labels));
const emit = defineEmits<{ reference: [id: string] }>();
const failedImages = reactive(new Set<string>());
const renderer = useMarkdownRenderer(() =>
  props.parts.some((part) => part.type === "text" || part.type === "code"),
);
// 图片加载失败只影响图片本身，无需再次解析同一消息的 Markdown。
const rendered = computed(() =>
  props.parts.map((part) =>
    part.type === "code" || part.type === "text"
      ? renderer.value?.renderPart(part, labels.value)
      : undefined,
  ),
);
function copy(event: MouseEvent) {
  const target = event.target as HTMLElement;
  const code = target
    .closest("[data-copy-code]")
    ?.closest(".wb-code")
    ?.querySelector("pre");
  if (!code) return;
  const select = () => {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(code);
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  if (navigator.clipboard?.writeText)
    void navigator.clipboard.writeText(code.textContent ?? "").catch(select);
  else select();
}
</script>
<template>
  <div
    class="wb-message-content break-words text-[15px] leading-7"
    :class="{ 'wb-message-content-compact': compact }"
    @click="copy"
  >
    <template v-for="(block, i) in parts" :key="i"
      ><template v-if="block.type === 'image'"
        ><img
          v-if="block.url && !failedImages.has(block.url)"
          :src="block.url"
          :alt="block.label"
          class="max-h-96 max-w-full"
          loading="lazy"
          @error="failedImages.add(block.url)"
        />
        <p v-else class="text-text-muted">
          {{ labels.unavailableAttachment(block.label) }}
        </p></template
      >
      <button
        v-else-if="block.type === 'reference'"
        type="button"
        class="my-1 flex max-w-full items-center gap-2 rounded border border-border-default bg-surface-panel px-2 py-1 text-left text-sm text-accent"
        @click="emit('reference', block.id)"
      >
        <Folder
          v-if="block.icon === 'directory'"
          aria-hidden="true"
          class="size-4 shrink-0"
        />
        <File
          v-else-if="block.icon === 'file'"
          aria-hidden="true"
          class="size-4 shrink-0"
        />
        <span class="break-all">{{ block.label }}</span>
      </button>
      <div v-else-if="rendered[i] !== undefined" v-html="rendered[i]" />
      <div v-else class="whitespace-pre-wrap">{{ block.text }}</div></template
    >
  </div>
</template>
