<script setup lang="ts">
import { computed, ref, watch } from "vue";
import WorkbenchButton from "./WorkbenchButton.vue";
import WorkbenchFormField from "./WorkbenchFormField.vue";
import WorkbenchSelect from "./WorkbenchSelect.vue";
import type { WorkbenchDateRangePreset, WorkbenchDateRangeValue } from "./dateRangeTypes";

const props = withDefaults(defineProps<{
  modelValue: WorkbenchDateRangeValue;
  presets?: readonly WorkbenchDateRangePreset[];
  min?: string;
  max?: string;
  disabled?: boolean;
}>(), {
  presets: () => [],
  disabled: false
});

const emit = defineEmits<{
  "update:modelValue": [value: WorkbenchDateRangeValue];
}>();

const start = ref(props.modelValue.start);
const end = ref(props.modelValue.end);
const editing = ref(false);

watch(() => [props.modelValue.start, props.modelValue.end] as const, ([from, to]) => {
  start.value = from;
  end.value = to;
});

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(`${value}T`);
}

function isValid({ start, end }: WorkbenchDateRangeValue) {
  return isDate(start) && isDate(end) && start <= end
    && (!props.min || start >= props.min) && (!props.max || end <= props.max);
}

function sameRange(left: WorkbenchDateRangeValue, right: WorkbenchDateRangeValue) {
  return left.start === right.start && left.end === right.end;
}

const customOption = "custom";
const presetOptions = computed(() => [
  ...props.presets.map((preset) => ({
    value: `preset:${preset.key}`,
    label: preset.label,
    disabled: !isValid(preset.value)
  })),
  { value: customOption, label: "自定义日期" }
]);
const activePreset = computed(() => props.presets.find((preset) => sameRange(preset.value, props.modelValue)));
const showDates = computed(() => editing.value || !activePreset.value);
const draft = computed(() => ({ start: start.value, end: end.value }));
const canApply = computed(() => !props.disabled && isValid(draft.value) && !sameRange(draft.value, props.modelValue));

function choosePreset(value: string) {
  if (value === customOption) {
    editing.value = true;
    return;
  }
  const preset = props.presets.find((candidate) => `preset:${candidate.key}` === value);
  if (!preset || props.disabled || !isValid(preset.value)) return;
  editing.value = false;
  start.value = preset.value.start;
  end.value = preset.value.end;
  if (!sameRange(preset.value, props.modelValue)) emit("update:modelValue", { ...preset.value });
}

function applyRange() {
  if (canApply.value) emit("update:modelValue", draft.value);
}
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-end gap-2">
    <WorkbenchFormField v-if="presets.length" label="日期" class="w-full sm:w-auto">
      <WorkbenchSelect
        :model-value="activePreset && !editing ? `preset:${activePreset.key}` : customOption"
        :options="presetOptions"
        :disabled="disabled"
        @update:model-value="choosePreset"
      />
    </WorkbenchFormField>
    <div v-if="showDates" class="flex min-w-0 flex-wrap items-end gap-2">
      <WorkbenchFormField label="开始日期" class="min-w-0 flex-1">
        <input v-model="start" class="input-base min-h-8" type="date" :min="min" :max="max" :disabled="disabled" @keydown.enter.prevent="applyRange" />
      </WorkbenchFormField>
      <WorkbenchFormField label="结束日期" class="min-w-0 flex-1">
        <input v-model="end" class="input-base min-h-8" type="date" :min="min" :max="max" :disabled="disabled" @keydown.enter.prevent="applyRange" />
      </WorkbenchFormField>
      <WorkbenchButton label="应用日期" size="sm" :disabled="!canApply" @click="applyRange" />
    </div>
  </div>
</template>
