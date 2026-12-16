<script setup lang="ts">
import { Search, X } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";
import WorkbenchIconButton from "./WorkbenchIconButton.vue";

const props = withDefaults(defineProps<{
  modelValue?: string;
  label?: string;
  placeholder?: string;
  debounceMs?: number;
  disabled?: boolean;
  autofocus?: boolean;
  controls?: string;
}>(), {
  modelValue: "",
  label: "搜索",
  placeholder: "搜索",
  debounceMs: 300,
});

const emit = defineEmits<{
  "update:modelValue": [value: string];
  search: [query: string];
  submit: [query: string];
  clear: [];
}>();

const input = useTemplateRef<HTMLInputElement>("input");
let timer: ReturnType<typeof setTimeout> | undefined;
let pendingQuery: string | undefined;
let composing = false;

function cancelPendingSearch() {
  clearTimeout(timer);
  timer = undefined;
  pendingQuery = undefined;
}

function search(value: string) {
  cancelPendingSearch();
  emit("search", value);
}

const value = computed({
  get: () => props.modelValue,
  set: (next: string) => {
    cancelPendingSearch();
    emit("update:modelValue", next);
    if (props.debounceMs <= 0) {
      search(next);
    } else {
      pendingQuery = next;
      timer = setTimeout(() => search(next), props.debounceMs);
    }
  },
});

function submit(event: KeyboardEvent) {
  if (composing || event.isComposing || event.keyCode === 229 || props.disabled) return;
  event.preventDefault();
  const query = input.value?.value ?? value.value;
  search(query);
  emit("submit", query);
}

function clear() {
  emit("update:modelValue", "");
  search("");
  emit("clear");
  input.value?.focus();
}

function startComposition() {
  composing = true;
  cancelPendingSearch();
}

function endComposition() {
  composing = false;
}

watch(() => props.disabled, (disabled) => {
  if (disabled) cancelPendingSearch();
});
watch(() => props.modelValue, (value) => {
  if (value !== pendingQuery) cancelPendingSearch();
});
onMounted(() => {
  if (props.autofocus) input.value?.focus({ preventScroll: true });
});
onBeforeUnmount(cancelPendingSearch);
</script>

<template>
  <div class="workbench-search-input relative flex min-w-0 items-center">
    <Search :size="15" class="pointer-events-none absolute left-2 shrink-0 text-text-subtle" aria-hidden="true" />
    <input
      ref="input"
      v-model="value"
      type="search"
      class="input-base workbench-search-input-field min-h-8 min-w-0"
      :aria-label="label"
      :aria-controls="controls"
      :placeholder="placeholder"
      :disabled="disabled"
      :data-workbench-autofocus="autofocus || undefined"
      @compositionstart="startComposition"
      @compositionend="endComposition"
      @change="endComposition"
      @keydown.enter="submit"
    />
    <WorkbenchIconButton
      v-if="value && !disabled"
      :icon="X"
      title="清空搜索"
      size="sm"
      class="absolute right-0.5"
      @click="clear"
    />
  </div>
</template>

<style scoped>
.workbench-search-input-field {
  padding-inline: 1.875rem;
}

.workbench-search-input-field::-webkit-search-cancel-button {
  appearance: none;
}

@media (pointer: coarse) {
  .workbench-search-input-field {
    min-height: 2.5rem;
    font-size: 16px;
  }
}
</style>
