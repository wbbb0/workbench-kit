<script setup lang="ts">
import { computed } from "vue";
import { WorkbenchSelect, type WorkbenchSelectAction } from "@workbench-kit/vue-workbench";
import type { SchemaMeta } from "../types";
import { compareRecordKeys, settingKey, settingValue } from "../settingsPages";

const props = defineProps<{
  path: string[];
  schema: SchemaMeta;
  values: Record<string, unknown>;
  modelValue: unknown;
  defaultValue?: unknown;
  defaultsAsPlaceholders?: boolean;
  disabled?: boolean;
  referenceOptions?: Record<string, { value: string; label?: string; group?: string }[]>;
  referenceActions?: (path: string[]) => readonly WorkbenchSelectAction[];
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
  action: [id: string];
}>();

const catalog = computed(() =>
  props.referenceOptions?.[settingKey(props.path)] ??
  props.referenceOptions?.[settingKey([...props.path.slice(0, -1), "*"])] ??
  Object.keys((settingValue(props.values, props.schema.reference?.path ?? []) ?? {}) as object)
    .sort(compareRecordKeys)
    .map(value => ({ value, label: value })),
);
const active = computed(() => props.modelValue == null ? undefined : String(props.modelValue));
const options = computed(() => {
  const value = active.value;
  if (!value || catalog.value.some(option => option.value === value)) return catalog.value;
  return [...catalog.value, { value, label: `${value}（不存在）`, disabled: true }];
});
const placeholder = computed(() => {
  if (active.value !== undefined || !props.defaultsAsPlaceholders || !props.defaultValue) return "未选择";
  const value = String(props.defaultValue);
  return catalog.value.find(option => option.value === value)?.label ?? value;
});
</script>

<template>
  <WorkbenchSelect
    class="w-full min-w-0"
    :model-value="active"
    :options="options"
    :placeholder="placeholder"
    :disabled="disabled"
    :actions="referenceActions?.(path)"
    @update:model-value="emit('update:modelValue', $event)"
    @action="emit('action', $event)"
  />
</template>
