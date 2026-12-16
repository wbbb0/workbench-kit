<script setup lang="ts" generic="Multiple extends boolean = false">
import { ChevronDown } from "@lucide/vue";
import { computed, ref, shallowRef, useAttrs, useId, useTemplateRef, watch } from "vue";
import type { WorkbenchOption, WorkbenchOptionLoader } from "./optionPickerTypes.js";
import type {
  WorkbenchSelectAction,
  WorkbenchSelectModel,
  WorkbenchSelectOption,
  WorkbenchSelectOptionLoader,
  WorkbenchSelectUpdate,
} from "./selectTypes.js";
import WorkbenchButton from "./WorkbenchButton.vue";
import WorkbenchOptionPicker from "./WorkbenchOptionPicker.vue";
import WorkbenchPopover from "./WorkbenchPopover.vue";

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
  modelValue?: WorkbenchSelectModel<Multiple>;
  multiple?: Multiple & boolean;
  options?: readonly WorkbenchSelectOption[];
  loadOptions?: WorkbenchSelectOptionLoader;
  selectedOptions?: readonly WorkbenchSelectOption[];
  searchable?: boolean;
  placeholder?: string;
  includePlaceholder?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  form?: string;
  size?: "sm" | "md";
  label?: string;
  clearable?: boolean;
  clearLabel?: string;
  actions?: readonly WorkbenchSelectAction[];
  menuClass?: string;
}>(), { includePlaceholder: true, searchable: undefined });

const emit = defineEmits<{
  "update:modelValue": [value: WorkbenchSelectUpdate<Multiple>];
  action: [id: string];
}>();

defineSlots<{
  option?(props: { option: WorkbenchOption; selected: boolean }): unknown;
  value?(props: { options: readonly WorkbenchOption[]; label: string }): unknown;
  actions?(props: { close: () => void }): unknown;
}>();

const attrs = useAttrs();
const trigger = useTemplateRef<HTMLButtonElement>("trigger");
const proxy = useTemplateRef<HTMLInputElement>("proxy");
const popupId = useId();
const validationId = useId();
const opened = ref(false);
const openWithSearchFocus = ref(true);
const invalidMessage = ref("");
const remembered = shallowRef(new Map<string, WorkbenchOption>());
const initialValue = typeof props.modelValue === "string" ? props.modelValue : [...(props.modelValue ?? [])];
const multiple = computed(() => props.multiple === true || Array.isArray(props.modelValue));
function normalize(option: WorkbenchSelectOption): WorkbenchOption {
  if (typeof option === "string") return { value: option, label: option };
  return { ...option, label: option.label ?? option.value };
}

const optionsByValue = computed(() => {
  const candidates = new Map<string, WorkbenchOption>();
  for (const raw of props.options ?? []) {
    const option = normalize(raw);
    if (!candidates.has(option.value)) candidates.set(option.value, option);
  }
  if (!multiple.value && props.includePlaceholder && props.placeholder && !props.loadOptions && !candidates.has("")) {
    const placeholder = { value: "", label: props.placeholder, disabled: props.required };
    return new Map([["", placeholder], ...candidates]);
  }
  return candidates;
});
const options = computed(() => [...optionsByValue.value.values()]);
const load = computed<WorkbenchOptionLoader | undefined>(() => {
  const loader = props.loadOptions;
  if (!loader) return undefined;
  return async request => {
    const page = await loader(request);
    return { ...page, items: page.items.map(normalize) };
  };
});
const preferredOptions = computed(() => new Map((props.selectedOptions ?? []).map(option => {
  const item = normalize(option);
  return [item.value, item];
})));
const selectedValues = computed(() => {
  const value = props.modelValue;
  if (typeof value === "string") return value ? [value] : [];
  return [...new Set(value ?? [])];
});
const selection = computed(() => selectedValues.value.map(value =>
  optionsByValue.value.get(value) ?? preferredOptions.value.get(value) ?? remembered.value.get(value) ?? { value, label: value },
));
const triggerLabel = computed(() =>
  selection.value.map(option => option.label).join(", ")
  || (props.modelValue === "" ? optionsByValue.value.get("")?.label : undefined)
  || props.placeholder
  || "",
);
function accessibleLabel() {
  const element = trigger.value;
  const root = element?.getRootNode();
  const ids = String(attrs["aria-labelledby"] ?? "").trim().split(/\s+/).filter(Boolean);
  const linkedLabel = root instanceof Document || root instanceof DocumentFragment
    ? ids.map(id => root.getElementById(id)?.textContent?.trim()).filter(Boolean).join(" ")
    : "";
  if (linkedLabel) return linkedLabel;
  const explicit = props.label || String(attrs["aria-label"] ?? "");
  if (explicit) return explicit;
  const label = element?.closest("label") ?? (element?.id && root instanceof Document
    ? root.querySelector(`label[for="${CSS.escape(element.id)}"]`)
    : undefined);
  return label?.textContent?.trim() || props.placeholder || "选项";
}
const searchable = computed(() => props.searchable ?? (Boolean(props.loadOptions) || options.value.length > 10));
const selectableValue = computed(() => {
  if (multiple.value) return selectedValues.value;
  return selectedValues.value[0] ?? (optionsByValue.value.has("") ? "" : undefined);
});
const clearAvailable = computed(() => props.clearable && selectedValues.value.length > 0);
const knownSelection = computed(() => selection.value.filter(option =>
  props.loadOptions || optionsByValue.value.has(option.value) || preferredOptions.value.has(option.value),
));
const submittedValues = computed(() => {
  if (knownSelection.value.length) {
    return knownSelection.value.filter(option => !option.disabled).map(option => option.value);
  }
  if (!multiple.value && !selectedValues.value.length && optionsByValue.value.has("") && !optionsByValue.value.get("")?.disabled) {
    return [""];
  }
  return [];
});
const validationValue = computed(() => knownSelection.value.length ? "selected" : "");

function rememberSelection(options: readonly WorkbenchOption[]) {
  if (!props.loadOptions || !options.length) return;
  const known = new Map(remembered.value);
  for (const option of options) known.set(option.value, option);
  remembered.value = known;
}

function updateValue(value: string | string[], notify = true) {
  if (props.disabled || trigger.value?.matches(":disabled")) return;
  invalidMessage.value = "";
  emit("update:modelValue", value as WorkbenchSelectUpdate<Multiple>);
  const element = trigger.value;
  if (!notify || !element) return;
  element.value = typeof value === "string" ? value : value.join(",");
  element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  element.value = selectedValues.value.join(",");
}

function select(value: string | string[]) {
  if (typeof value === "string") close();
  if (typeof value === "string" && value === props.modelValue) return;
  updateValue(value);
}

function clear() {
  close();
  updateValue(multiple.value ? [] : "");
}

function close() {
  opened.value = false;
}

function toggle() {
  if (opened.value) close();
  else if (!props.disabled && !trigger.value?.matches(":disabled")) opened.value = true;
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Enter" || event.key === " ") openWithSearchFocus.value = true;
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  openWithSearchFocus.value = true;
  if (!props.disabled) opened.value = true;
}

function runAction(action: WorkbenchSelectAction) {
  if (action.disabled || props.disabled || trigger.value?.matches(":disabled")) return;
  close();
  emit("action", action.id);
}

function markInvalid(event: Event) {
  event.preventDefault();
  invalidMessage.value = proxy.value?.validationMessage || "请选择一个选项";
  const input = proxy.value;
  const firstInvalid = [...(input?.form?.elements ?? [])].find(element =>
    "willValidate" in element && element.willValidate && "validity" in element
      && !(element.validity as ValidityState).valid,
  );
  if (!firstInvalid || firstInvalid === input) trigger.value?.focus();
}

watch(selectedValues, values => {
  const selected = new Set(values);
  if ([...remembered.value.keys()].some(value => !selected.has(value))) {
    remembered.value = new Map([...remembered.value].filter(([value]) => selected.has(value)));
  }
});
watch(() => props.loadOptions, () => { remembered.value = new Map(); });
watch(() => props.disabled, disabled => {
  if (disabled) close();
});
watch(validationValue, () => {
  invalidMessage.value = "";
});
watch([trigger, () => props.form, () => props.name, () => props.required], ([element], _, onCleanup) => {
  const form = element?.form;
  if (!form || (!props.name && !props.required)) return;
  function reset(event: Event) {
    void Promise.resolve().then(() => {
      if (event.defaultPrevented || !element?.isConnected) return;
      close();
      updateValue(multiple.value
        ? (typeof initialValue === "string" ? [] : [...initialValue])
        : (typeof initialValue === "string" ? initialValue : ""), false);
      if (proxy.value) proxy.value.value = validationValue.value;
    });
  }
  form.addEventListener("reset", reset);
  onCleanup(() => form.removeEventListener("reset", reset));
}, { flush: "post" });
</script>

<template>
  <span class="contents">
    <button
      v-bind="$attrs"
      ref="trigger"
      type="button"
      class="workbench-select input-base flex min-w-0 items-center justify-between gap-2 text-left"
      :class="size === 'sm' ? 'workbench-select-sm' : 'workbench-select-md'"
      data-workbench-select
      :form="form"
      :value="selectedValues.join(',')"
      :disabled="disabled"
      aria-haspopup="dialog"
      :aria-expanded="opened"
      :aria-label="label || ($attrs['aria-label'] as string | undefined)"
      :aria-controls="opened ? popupId : ($attrs['aria-controls'] as string | undefined)"
      :aria-required="required || ($attrs['aria-required'] as boolean | undefined)"
      :aria-invalid="invalidMessage ? true : ($attrs['aria-invalid'] as boolean | undefined)"
      :aria-errormessage="invalidMessage ? validationId : ($attrs['aria-errormessage'] as string | undefined)"
      @pointerdown="openWithSearchFocus = $event.pointerType !== 'touch'"
      @click="toggle"
      @keydown="onKeydown"
    >
      <span class="min-w-0 flex-1 truncate" :class="{ 'text-text-subtle': !selection.length }">
        <slot name="value" :options="selection" :label="triggerLabel">{{ triggerLabel }}</slot>
      </span>
      <ChevronDown :size="14" class="shrink-0 text-text-muted" aria-hidden="true" />
    </button>
    <template v-if="name">
      <input
        v-for="value in submittedValues"
        :key="value"
        type="hidden"
        :name="name"
        :form="form"
        :value="value"
        :disabled="disabled"
      />
    </template>
    <input
      v-if="required"
      ref="proxy"
      type="text"
      class="workbench-select-validation sr-only"
      tabindex="-1"
      aria-hidden="true"
      :form="form"
      autocomplete="off"
      required
      :disabled="disabled"
      :value="validationValue"
      @invalid="markInvalid"
    />
    <span v-if="invalidMessage" :id="validationId" class="text-xs text-danger" role="alert">{{ invalidMessage }}</span>

    <WorkbenchPopover
      v-if="opened && trigger"
      :id="popupId"
      :anchor="trigger"
      :label="accessibleLabel()"
      :menu-class="menuClass"
      :focus-search="openWithSearchFocus"
      match-anchor-width
      return-tab-to-anchor
      @close="close"
    >
      <WorkbenchOptionPicker
        class="workbench-select-options"
        :model-value="selectableValue"
        :multiple="multiple"
        :options="options"
        :load-options="load"
        :selected-options="selection"
        :searchable="searchable"
        :label="accessibleLabel()"
        :search-placeholder="searchPlaceholder"
        :empty-message="emptyMessage"
        @update:model-value="select"
        @resolved-selection="rememberSelection"
        @select="rememberSelection([$event])"
      >
        <template v-if="$slots.option" #option="slotProps">
          <slot name="option" v-bind="slotProps" />
        </template>
      </WorkbenchOptionPicker>
      <div v-if="actions?.length || clearAvailable || $slots.actions" class="flex shrink-0 flex-col items-stretch border-t border-border-default p-1.5">
        <WorkbenchButton
          v-if="clearAvailable"
          variant="ghost"
          size="sm"
          class="justify-start"
          :label="clearLabel || '清除选择'"
          @click="clear"
        />
        <WorkbenchButton
          v-for="action in actions"
          :key="action.id"
          variant="ghost"
          size="sm"
          class="justify-start"
          :label="action.label"
          :icon="action.icon"
          :disabled="action.disabled"
          @click="runAction(action)"
        />
        <slot name="actions" :close="close" />
      </div>
    </WorkbenchPopover>
  </span>
</template>

<style scoped>
.workbench-select-options {
  width: max(20rem, 100%);
}

.workbench-select:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.workbench-select-validation {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
}

.workbench-select-sm {
  min-height: 1.5rem;
  padding: 0.125rem 0.375rem;
}

.workbench-select-md {
  min-height: 2rem;
}
</style>
