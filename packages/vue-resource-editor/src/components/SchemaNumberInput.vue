<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import { pendingSettingInput } from "../settingsDraftActions";
import { listNumberAlternatives, resolveNumberAlternative, resolveNumberScale } from "@workbench-kit/schema";
import type { SchemaMeta } from "../types";
const props = defineProps<{
  errorId?: string;
  schema: SchemaMeta;
  inputId?: string;
  modelValue: unknown;
  defaultValue?: unknown;
  placeholder?: string;
  disabled?: boolean;
  preserveRawNumber?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: unknown] }>();
const alternatives = computed(() => listNumberAlternatives(props.schema));
const alternative = computed(() => resolveNumberAlternative(props.schema, props.modelValue));
const scaleSpec = computed(() => resolveNumberScale(props.schema));
const scale = ref(scaleSpec.value?.defaultScale ?? 1);
watch(
  () => [props.schema.format, props.schema.timescale, props.schema.byteScale] as const,
  () => {
    scale.value = scaleSpec.value?.defaultScale ?? 1;
  },
);
const display = computed(() =>
  typeof props.modelValue === "number"
    ? props.modelValue / scale.value
    : (props.modelValue ?? ""),
);
const hint = computed(() =>
  typeof props.defaultValue === "number"
    ? String(props.defaultValue / scale.value)
    : props.placeholder,
);
const step = computed(() =>
  props.schema.step !== undefined
    ? props.schema.step / scale.value
    : props.schema.integer && scale.value === 1
      ? 1
      : "any",
);
const bounded = computed(
  () =>
    !scaleSpec.value &&
    props.schema.control !== "number" &&
    Number.isFinite(props.schema.min) &&
    Number.isFinite(props.schema.max) &&
    props.schema.max! > props.schema.min!,
);
const rangeValue = computed(() => {
  const candidate = Number(
    props.modelValue === undefined || props.modelValue === ""
      ? props.defaultValue
      : props.modelValue,
  );
  return Number.isFinite(candidate) ? candidate : props.schema.min;
});
const pending = inject(pendingSettingInput, undefined);
const editing = ref<string>();
onBeforeUnmount(cancel);
function cancel() {
  editing.value = undefined;
  if (pending?.value === commit) pending.value = undefined;
}
watch(() => props.inputId, cancel);
watch(alternative, cancel);
function changeAlternative(event: Event) {
  cancel();
  const value = (event.target as HTMLSelectElement).value;
  emit("update:modelValue", resolveNumberAlternative(props.schema, value)?.value);
}
function input(event: Event) {
  const raw = (event.target as HTMLInputElement).value;
  if (!props.schema.commitOnBlur) return publish(raw);
  editing.value = raw;
  if (pending) pending.value = commit;
}
function commit() {
  const raw = editing.value;
  if (raw === undefined) return;
  cancel();
  publish(raw);
}
function onKey(event: KeyboardEvent) {
  if (!props.schema.commitOnBlur || event.isComposing) return;
  if (event.key === "Escape" && editing.value !== undefined) {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  } else if (event.key === "Enter") {
    event.preventDefault();
    commit();
  }
}
function publish(raw: string) {
  if (!raw.trim()) {
    emit("update:modelValue", props.preserveRawNumber ? "" : null);
    return;
  }
  const parsed = Number(raw);
  if ((scaleSpec.value || props.schema.commitOnBlur) && Number.isFinite(parsed * scale.value))
    emit("update:modelValue", parsed * scale.value);
  else if (props.preserveRawNumber) emit("update:modelValue", raw);
  else emit("update:modelValue", Number.isFinite(parsed) ? parsed : null);
}
</script>
<template>
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <input
      v-if="bounded && !alternative"
      type="range"
      class="min-w-20 flex-1 accent-accent"
      :aria-label="(schema.title || '数值') + '滑条'"
      :min="schema.min"
      :max="schema.max"
      :step="step"
      :value="rangeValue"
      :disabled="disabled"
      @input="
        emit(
          'update:modelValue',
          Number(($event.target as HTMLInputElement).value),
        )
      "
    />
    <input
      v-if="!alternative"
      :id="inputId"
      :aria-invalid="errorId ? true : undefined"
      :aria-describedby="errorId"
      :type="schema.commitOnBlur || preserveRawNumber ? 'text' : 'number'"
      inputmode="decimal"
      class="input-base h-7 min-w-0 flex-1 px-1.5 py-0.5"
      :class="bounded || scaleSpec ? 'w-20' : 'w-32'"
      :value="editing ?? display"
      :placeholder="hint"
      :min="schema.min === undefined ? undefined : schema.min / scale"
      :max="schema.max === undefined ? undefined : schema.max / scale"
      :step="step"
      :disabled="disabled"
      @input="input"
      @blur="commit"
      @keydown="onKey"
    />
    <select
      v-if="scaleSpec && !alternative"
      v-model.number="scale"
      :aria-label="(schema.title || scaleSpec.label) + '单位'"
      class="input-base h-7 shrink-0 px-1"
      :disabled="disabled"
    >
      <option v-for="unit in scaleSpec.units" :key="unit.scale" :value="unit.scale">
        {{ unit.label }}
      </option>
    </select>
    <select
      v-if="alternatives.length"
      :id="alternative ? inputId : undefined"
      :aria-label="(schema.title || '数值') + '类型'"
      :aria-invalid="errorId ? true : undefined"
      :aria-describedby="errorId"
      class="input-base h-7 min-w-0 max-w-full px-1"
      :class="{ 'w-auto': !alternative }"
      :value="alternative?.value ?? ''"
      :disabled="disabled"
      @change="changeAlternative"
    >
      <option value="">数值</option>
      <option v-for="option in alternatives" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
  </div>
</template>
