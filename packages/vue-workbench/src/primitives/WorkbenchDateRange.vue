<script setup lang="ts">
import { computed, ref, watch } from "vue";
import WorkbenchButton from "./WorkbenchButton.vue";
import WorkbenchFormField from "./WorkbenchFormField.vue";
import WorkbenchSelect from "./WorkbenchSelect.vue";
import {
  isCalendarDate,
  type WorkbenchDateRangeOption,
  type WorkbenchDateRangeSelection,
  type WorkbenchDateRangeValue,
} from "./dateRangeTypes";

const props = withDefaults(defineProps<{
  modelValue: WorkbenchDateRangeValue;
  selection?: WorkbenchDateRangeSelection;
  presets?: readonly WorkbenchDateRangeOption[];
  min?: string;
  max?: string;
  disabled?: boolean;
}>(), {
  presets: () => [],
  disabled: false
});

const emit = defineEmits<{
  "update:modelValue": [value: WorkbenchDateRangeValue];
  "update:selection": [value: WorkbenchDateRangeSelection];
}>();

function initialDraft(): WorkbenchDateRangeValue {
  const range = props.selection?.kind === "custom" ? props.selection : props.modelValue;
  return { start: range.start, end: range.end };
}

const draft = ref(initialDraft());
const editing = ref(false);

watch([
  () => props.selection?.kind,
  () => props.selection?.kind === "preset" ? props.selection.key : undefined,
  () => props.selection?.kind === "custom" ? props.selection.start : undefined,
  () => props.selection?.kind === "custom" ? props.selection.end : undefined,
  () => props.modelValue.start,
  () => props.modelValue.end,
], ([kind], [previousKind]) => {
  draft.value = initialDraft();
  if (kind || previousKind) editing.value = false;
});

function isValid({ start, end }: WorkbenchDateRangeValue) {
  return isCalendarDate(start) && isCalendarDate(end) && start <= end
    && (!props.min || start >= props.min) && (!props.max || end <= props.max);
}

function sameRange(left: WorkbenchDateRangeValue, right: WorkbenchDateRangeValue) {
  return left.start === right.start && left.end === right.end;
}

const customOption = "custom";
function isUsablePreset(preset: WorkbenchDateRangeOption) {
  return preset.value === null ? props.selection !== undefined : isValid(preset.value);
}

const presetOptions = computed(() => [
  ...props.presets.map((preset) => ({
    value: `preset:${preset.key}`,
    label: preset.label,
    disabled: !isUsablePreset(preset)
  })),
  { value: customOption, label: "自定义日期" }
]);
const activePreset = computed(() => {
  const selection = props.selection;
  if (selection?.kind === "preset") return props.presets.find((preset) => preset.key === selection.key);
  if (selection?.kind === "custom") return undefined;
  return props.presets.find((preset) => preset.value && sameRange(preset.value, props.modelValue));
});
const showDates = computed(() => editing.value || !activePreset.value);
const canApply = computed(() => !props.disabled && isValid(draft.value)
  && (props.selection?.kind === "preset" || !sameRange(draft.value, initialDraft())));

function choosePreset(value: string) {
  if (props.disabled) return;
  if (value === customOption) {
    editing.value = true;
    return;
  }
  const preset = props.presets.find((candidate) => `preset:${candidate.key}` === value);
  if (!preset || !isUsablePreset(preset)) return;
  editing.value = false;
  if (props.selection) {
    draft.value = initialDraft();
    if (props.selection.kind !== "preset" || props.selection.key !== preset.key) {
      emit("update:selection", { kind: "preset", key: preset.key });
    }
  } else if (preset.value) {
    draft.value = { ...preset.value };
    if (!sameRange(preset.value, props.modelValue)) emit("update:modelValue", { ...preset.value });
  }
}

function applyRange() {
  if (!canApply.value) return;
  if (props.selection) {
    emit("update:selection", { kind: "custom", ...draft.value });
  } else {
    emit("update:modelValue", { ...draft.value });
  }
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
      <WorkbenchFormField label="开始日期" class="w-36 min-w-0 flex-[1_1_8rem]">
        <input v-model="draft.start" class="input-base min-h-8" type="date" :min="min" :max="max" :disabled="disabled" @keydown.enter.prevent="applyRange" />
      </WorkbenchFormField>
      <WorkbenchFormField label="结束日期" class="w-36 min-w-0 flex-[1_1_8rem]">
        <input v-model="draft.end" class="input-base min-h-8" type="date" :min="min" :max="max" :disabled="disabled" @keydown.enter.prevent="applyRange" />
      </WorkbenchFormField>
      <WorkbenchButton label="应用日期" size="sm" class="min-h-8" :disabled="!canApply" @click="applyRange" />
    </div>
  </div>
</template>
