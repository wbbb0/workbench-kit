<script setup lang="ts">
import { computed, onDeactivated, ref, shallowRef, watch } from "vue";
import { ChevronDown, ChevronLeft, Plus } from "@lucide/vue";
import WorkbenchButton from "./WorkbenchButton.vue";
import WorkbenchFilterChip from "./WorkbenchFilterChip.vue";
import WorkbenchOptionPicker from "./WorkbenchOptionPicker.vue";
import WorkbenchPopover from "./WorkbenchPopover.vue";
import type { WorkbenchFilter, WorkbenchFilterField } from "./filterTypes.js";
import type { WorkbenchOption } from "./optionPickerTypes.js";

const props = defineProps<{
  fields: readonly WorkbenchFilterField[];
  filters: readonly WorkbenchFilter[];
}>();
const emit = defineEmits<{
  change: [key: string, option: WorkbenchOption];
  remove: [key: string];
  clear: [];
}>();

const anchor = shallowRef<HTMLElement>();
const choosing = ref<string>();
const fromList = ref(false);
const byKey = computed(() => new Map(props.fields.map((f) => [f.key, f])));
const selected = computed(() => new Map(props.filters.map((f) => [f.key, f])));
const pinned = computed(() => props.fields.filter((f) => f.pinnedLabel));
const chips = computed(() =>
  props.filters.filter((f) => !byKey.value.get(f.key)?.pinnedLabel),
);
const fields = computed(() =>
  props.fields
    .filter((f) => !f.pinnedLabel)
    .map((f) => ({
      value: f.key,
      label: f.label,
      description: selected.value.get(f.key)?.label,
    })),
);
const field = computed(() =>
  choosing.value === undefined ? undefined : byKey.value.get(choosing.value),
);

function close() {
  anchor.value = undefined;
  choosing.value = undefined;
}
function open(event: MouseEvent, key?: string) {
  if (anchor.value === event.currentTarget) return close();
  anchor.value = event.currentTarget as HTMLElement;
  fromList.value = key === undefined;
  choosing.value = key;
}
function change(option?: WorkbenchOption) {
  if (!field.value) return;
  if (option) emit("change", field.value.key, option);
  else emit("remove", field.value.key);
  close();
}
watch(
  () => JSON.stringify(props.filters.map(({ key, value }) => [key, value])),
  close,
);
watch(field, (current) => {
  if (!current && choosing.value !== undefined) close();
});
onDeactivated(close);
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-end gap-2">
    <slot name="leading" />
    <div
      v-if="fields.length || pinned.length || chips.length"
      class="flex min-w-0 flex-wrap items-end gap-2 [&>button]:min-h-8"
    >
      <WorkbenchButton
        v-for="item in pinned"
        :key="item.key"
        :icon="ChevronDown"
        icon-position="end"
        class="max-w-full"
        :aria-label="
          item.label + '：' + (selected.get(item.key)?.label ?? item.pinnedLabel)
        "
        aria-haspopup="dialog"
        @click="open($event, item.key)"
        ><span class="truncate">{{
          selected.get(item.key)?.label ?? item.pinnedLabel
        }}</span></WorkbenchButton
      >
      <WorkbenchButton
        v-if="fields.length"
        :icon="Plus"
        label="添加筛选"
        aria-haspopup="dialog"
        @click="open($event)"
      />
      <WorkbenchButton
        v-if="chips.length"
        variant="ghost"
        label="清除筛选"
        @click="emit('clear')"
      />
    </div>
    <slot name="trailing" />
    <div
      v-if="chips.length"
      class="flex w-full min-w-0 flex-wrap gap-1.5"
      role="group"
      aria-label="生效筛选"
    >
      <WorkbenchFilterChip
        v-for="chip in chips"
        :key="chip.key"
        :label="
          byKey.has(chip.key)
            ? byKey.get(chip.key)!.label + ' · ' + chip.label
            : chip.label
        "
        :remove-label="chip.removeLabel"
        :editable="byKey.has(chip.key)"
        @edit="open($event, chip.key)"
        @remove="emit('remove', chip.key)"
      />
    </div>
    <WorkbenchPopover
      v-if="anchor"
      :anchor="anchor"
      :label="field?.label ?? '添加筛选'"
      @close="close"
    >
      <template v-if="field">
        <WorkbenchButton
          v-if="fromList"
          :icon="ChevronLeft"
          variant="ghost"
          title="返回筛选条件"
          @click="choosing = undefined"
          >{{ field.label }}</WorkbenchButton
        >
        <WorkbenchButton
          v-if="field.pinnedLabel"
          variant="ghost"
          :label="field.pinnedLabel"
          @click="change()"
        />
        <WorkbenchOptionPicker
          :key="field.key"
          :label="field.label"
          :model-value="selected.get(field.key)?.value"
          :selected-options="filters.filter((item) => item.key === field?.key)"
          :options="field.options"
          :load-options="field.loadOptions"
          :searchable="field.searchable"
          autofocus
          @select="change"
        />
      </template>
      <WorkbenchOptionPicker
        v-else
        label="筛选条件"
        :options="fields"
        autofocus
        @select="choosing = $event.value"
      />
    </WorkbenchPopover>
  </div>
</template>
