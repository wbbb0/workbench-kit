<script setup lang="ts">
import type { WorkbenchMultiSelectOption } from "./multiSelectTypes.js";
import WorkbenchSelect from "./WorkbenchSelect.vue";

defineOptions({ inheritAttrs: false });

withDefaults(defineProps<{
  modelValue: readonly string[];
  options: readonly WorkbenchMultiSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  menuClass?: string;
}>(), {
  placeholder: "Select options",
  searchPlaceholder: "Search",
  emptyMessage: "No options",
  disabled: false,
  menuClass: ""
});

defineEmits<{
  "update:modelValue": [value: string[]];
}>();
</script>

<template>
  <WorkbenchSelect
    v-bind="$attrs"
    multiple
    searchable
    :model-value="modelValue"
    :options="options"
    :placeholder="placeholder"
    :search-placeholder="searchPlaceholder"
    :empty-message="emptyMessage"
    :disabled="disabled"
    :menu-class="menuClass"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>
