<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { resolveMessageLabels, type MessageLabels } from "./labels";
import { useMarkdownRenderer } from "./useMarkdownRenderer";

const props = defineProps<{
  text: string;
  compact?: boolean;
  labels?: Partial<MessageLabels>;
}>();

const renderer = useMarkdownRenderer(() => !!props.text);
const codeLabel = computed(() => resolveMessageLabels(props.labels).code);
const renderedHtml = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;
let lastRenderAt = 0;
let cachedBlocks: { src: string; html: string }[] = [];
const THROTTLE_MS = 96;

function renderNow(raw: string) {
  lastRenderAt = Date.now();
  const engine = renderer.value;
  if (!engine) return;
  const { closed, openTail } = engine.splitStreamingSource(raw);
  const blocks = engine.splitStableBlocks(closed);
  const settledCount = openTail
    ? blocks.length
    : Math.max(0, blocks.length - 1);
  let matched = 0;
  while (
    matched < settledCount &&
    matched < cachedBlocks.length &&
    cachedBlocks[matched]!.src === blocks[matched]
  ) {
    matched++;
  }
  const nextCache = cachedBlocks.slice(0, matched);
  let html = "";
  for (let i = 0; i < matched; i++) {
    html += nextCache[i]!.html;
  }
  for (let i = matched; i < blocks.length; i++) {
    const src = blocks[i]!;
    const blockHtml = engine.renderStreamingBlock(src, codeLabel.value);
    if (i < settledCount) nextCache.push({ src, html: blockHtml });
    html += blockHtml;
  }
  cachedBlocks = nextCache;
  if (openTail) {
    html += engine.renderOpenFence(
      openTail.code,
      openTail.lang || codeLabel.value,
    );
  }
  renderedHtml.value = html;
}

watch(
  [() => props.text, renderer, codeLabel],
  ([next, engine, label], previous) => {
    if (!engine) return;
    if (previous[2] !== label) cachedBlocks = [];
    const elapsed = Date.now() - lastRenderAt;
    if (elapsed >= THROTTLE_MS) {
      clearTimeout(timer);
      timer = undefined;
      renderNow(next);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = undefined;
        renderNow(props.text);
      }, THROTTLE_MS - elapsed);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearTimeout(timer);
});
</script>

<template>
  <div
    class="wb-message-content break-words text-[15px] leading-7"
    :class="{ 'wb-message-content-compact': compact }"
    v-if="renderer"
    v-html="renderedHtml"
  />
  <div
    v-else
    class="wb-message-content whitespace-pre-wrap break-words text-[15px] leading-7"
    :class="{ 'wb-message-content-compact': compact }"
  >
    {{ text }}
  </div>
</template>
