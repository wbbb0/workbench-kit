<script setup lang="ts">
import { Check } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, shallowRef, useId, useTemplateRef, watch } from "vue";
import { useOptionSource } from "../composables/useOptionSource.js";
import type { WorkbenchOption, WorkbenchOptionLoader } from "./optionPickerTypes.js";
import WorkbenchButton from "./WorkbenchButton.vue";
import WorkbenchSearchInput from "./WorkbenchSearchInput.vue";

const props = withDefaults(defineProps<{
  options?: readonly WorkbenchOption[];
  loadOptions?: WorkbenchOptionLoader;
  selectedOptions?: readonly WorkbenchOption[];
  searchable?: boolean;
  modelValue?: string | readonly string[];
  multiple?: boolean;
  label?: string;
  searchPlaceholder?: string;
  autofocus?: boolean;
  emptyMessage?: string;
}>(), {
  options: () => [],
  selectedOptions: () => [],
  multiple: undefined,
  label: "选项",
});

const emit = defineEmits<{
  "update:modelValue": [value: string | string[]];
  select: [option: WorkbenchOption];
  resolvedSelection: [options: readonly WorkbenchOption[]];
}>();

defineSlots<{
  option?(props: { option: WorkbenchOption; selected: boolean }): unknown;
}>();

const listId = useId();
const list = useTemplateRef<HTMLDivElement>("list");
const opened = ref(false);
const input = ref("");
const searched = ref("");
const activeValue = ref<string>();
const query = computed(() => props.searchable ? input.value.trim() : "");
const committed = computed(() => props.searchable ? searched.value.trim() : "");
const waiting = computed(() => Boolean(props.loadOptions) && query.value !== committed.value);
const { items: remoteItems, loading, error, hasMore, loadMore, retry } = useOptionSource({
  loadOptions: () => props.loadOptions,
  query: () => committed.value,
  enabled: () => opened.value && !waiting.value,
});

const isMultiple = computed(() => props.multiple ?? Array.isArray(props.modelValue));
const selection = computed(() => {
  const value = props.modelValue;
  return new Set(typeof value === "string" ? [value] : value ?? []);
});
const source = computed(() => props.loadOptions ? remoteItems.value : props.options);
const available = computed(() => {
  const items = new Map<string, WorkbenchOption>();
  for (const option of source.value) if (!items.has(option.value)) items.set(option.value, option);
  return items;
});

watch([selection, available], ([selected, options]) => {
  emit("resolvedSelection", [...selected].flatMap(value => {
    const option = options.get(value);
    return option ? [option] : [];
  }));
}, { immediate: true });

const remembered = shallowRef(new Map<string, WorkbenchOption>());
watch([selection, available], ([selected, options]) => {
  const known = new Map<string, WorkbenchOption>();
  for (const value of selected) {
    const option = options.get(value) ?? remembered.value.get(value);
    if (option) known.set(value, option);
  }
  remembered.value = known;
}, { immediate: true });

const candidates = computed(() => {
  const items = [...available.value.values()];
  if (props.loadOptions || !query.value) return items;
  const term = query.value.toLocaleLowerCase();
  return items.filter(option => [option.label, option.value, option.description, option.group].some(
    field => field?.toLocaleLowerCase().includes(term),
  ));
});

const groups = computed(() => {
  const result = new Map<string, { label?: string; options: WorkbenchOption[] }>();
  const matches = new Set<string>();
  for (const option of candidates.value) {
    const key = `group:${option.group ?? ""}`;
    const group = result.get(key) ?? { label: option.group, options: [] };
    group.options.push(option);
    result.set(key, group);
    matches.add(option.value);
  }
  const known = new Map(props.selectedOptions.map(option => [option.value, option]));
  const missing = [...selection.value].filter(value => !matches.has(value)).map(value =>
    known.get(value) ?? available.value.get(value) ?? remembered.value.get(value) ?? { value, label: value },
  );
  if (missing.length) result.set("selected", { label: "已选", options: missing });
  return [...result];
});

const navigable = computed(() => groups.value.flatMap(([, group]) => group.options).filter(option => !option.disabled));

function focusActive() {
  const current = list.value?.querySelector<HTMLElement>("[role='option'][tabindex='0']");
  if (current) {
    current.focus({ preventScroll: true });
    current.scrollIntoView({ block: "nearest" });
  } else {
    list.value?.focus({ preventScroll: true });
  }
}

watch(navigable, (options) => {
  if (options.some(option => option.value === activeValue.value)) return;
  const ownedFocus = list.value?.contains(list.value.ownerDocument.activeElement);
  activeValue.value = options.find(option => selection.value.has(option.value))?.value ?? options[0]?.value;
  if (ownedFocus) void nextTick(focusActive);
}, { immediate: true });

function navigate(event: KeyboardEvent, fromSearch = false) {
  if (event.isComposing || event.keyCode === 229) return;
  const options = navigable.value;
  if (!options.length) return;
  const current = fromSearch || event.target === list.value
    ? -1
    : options.findIndex(option => option.value === activeValue.value);
  let index: number;
  switch (event.key) {
    case "ArrowDown": index = (current + 1) % options.length; break;
    case "ArrowUp": index = current <= 0 ? options.length - 1 : current - 1; break;
    case "Home": index = 0; break;
    case "End": index = options.length - 1; break;
    default: return;
  }
  event.preventDefault();
  activeValue.value = options[index]?.value;
  void nextTick(focusActive);
}

function select(option: WorkbenchOption) {
  if (option.disabled) return;
  let value: string | string[] = option.value;
  if (isMultiple.value) {
    const next = new Set(selection.value);
    if (next.has(option.value)) next.delete(option.value);
    else next.add(option.value);
    value = [...next];
  }
  emit("update:modelValue", value);
  emit("select", option);
}

function requestPage(event: MouseEvent, action: () => Promise<void> | undefined) {
  if (event.currentTarget === list.value?.ownerDocument.activeElement) list.value?.focus({ preventScroll: true });
  void action();
}

onMounted(() => {
  opened.value = true;
  if (props.autofocus && !props.searchable) focusActive();
});
</script>

<template>
  <div class="workbench-option-picker flex min-h-0 flex-col overflow-hidden">
    <div v-if="searchable" class="shrink-0 px-1.5 pb-1 pt-1.5">
      <WorkbenchSearchInput
        v-model="input"
        :controls="listId"
        :placeholder="searchPlaceholder"
        :autofocus="autofocus"
        data-workbench-focus-search
        @search="searched = $event"
        @keydown.down="navigate($event, true)"
        @keydown.up="navigate($event, true)"
      />
    </div>
    <div class="min-h-0 overflow-auto overscroll-contain p-1.5">
      <div
        :id="listId"
        ref="list"
        role="listbox"
        :aria-label="label"
        :aria-multiselectable="isMultiple || undefined"
        :aria-busy="loading || waiting || undefined"
        :tabindex="navigable.length ? -1 : 0"
        data-workbench-autofocus
        @keydown="navigate($event)"
      >
        <div
          v-for="[key, group] in groups"
          :key="key"
          :role="group.label ? 'group' : 'presentation'"
          :aria-label="group.label"
          class="not-first:mt-1"
        >
          <div v-if="group.label" aria-hidden="true" class="px-2 py-1 text-xs text-text-muted">{{ group.label }}</div>
          <button
            v-for="option in group.options"
            :key="option.value"
            type="button"
            role="option"
            :data-option-value="option.value"
            :aria-selected="selection.has(option.value)"
            :disabled="option.disabled"
            :tabindex="!option.disabled && activeValue === option.value ? 0 : -1"
            class="workbench-option-picker-row flex w-full min-w-0 items-center gap-2 rounded-sm px-2 py-1 text-left text-text-primary hover:enabled:bg-surface-hover focus-visible:bg-surface-hover disabled:text-text-subtle"
            :class="{ 'bg-surface-selected-muted': selection.has(option.value) }"
            @focus="activeValue = option.value"
            @click="select(option)"
          >
            <slot name="option" :option="option" :selected="selection.has(option.value)">
              <component :is="option.icon" v-if="option.icon" :size="16" class="shrink-0" aria-hidden="true" />
              <span class="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                <span>{{ option.label }}</span>
                <span v-if="option.description" class="text-xs text-text-muted">{{ option.description }}</span>
              </span>
            </slot>
            <Check v-if="selection.has(option.value)" :size="14" class="ml-auto shrink-0 text-text-accent" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div v-if="loading || waiting" role="status" class="px-2 py-1.5 text-text-muted">加载中…</div>
      <div v-else-if="error" class="flex items-center justify-between gap-2 px-2 py-1">
        <span role="status" class="text-danger">选项加载失败</span>
        <WorkbenchButton label="重试" variant="ghost" size="sm" @click="requestPage($event, retry)" />
      </div>
      <WorkbenchButton v-else-if="hasMore" label="加载更多" variant="ghost" size="sm" class="w-full justify-center" @click="requestPage($event, loadMore)" />
      <div v-else-if="!candidates.length" role="status" class="px-2 py-1.5 text-text-muted">
        {{ query ? "未找到匹配的选项" : emptyMessage ?? "暂无选项" }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.workbench-option-picker {
  width: 20rem;
  max-width: 100%;
  max-height: 26rem;
}

.workbench-option-picker-row {
  min-height: 2rem;
}

@media (pointer: coarse) {
  .workbench-option-picker-row {
    min-height: 2.5rem;
  }
}
</style>
