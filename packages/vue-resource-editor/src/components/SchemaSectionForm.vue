<script setup lang="ts">
import { computed, useId } from "vue";
import {
  applyVariantChange,
  cloneValueWithoutSecrets,
  ownProperty,
} from "@workbench-kit/schema";
import { GripVertical } from "@lucide/vue";
import { WorkbenchButton, WorkbenchSelect, type WorkbenchSelectAction } from "@workbench-kit/vue-workbench";
import SchemaField from "./SchemaField.vue";
import SchemaReferenceField from "./SchemaReferenceField.vue";
import SchemaSecretInput from "./SchemaSecretInput.vue";
import { useArrayDragReorder } from "../composables/useArrayDragReorder";
import type { SchemaMeta } from "../types";
import {
  initialSettingValue,
  settingAt,
  settingKey,
  settingValue,
  settingBranch,
} from "../settingsPages";
import { schemaSectionRows, type SectionRow } from "../schemaSections";

const props = withDefaults(
  defineProps<{
    schema: SchemaMeta;
    values: Record<string, unknown>;
    overrides?: Record<string, unknown>;
    secrets?: Record<string, boolean>;
    secretInputs?: Record<string, string>;
    referenceActions?: (path: string[]) => readonly WorkbenchSelectAction[];
    referenceOptions?: Record<
      string,
      { value: string; label?: string; group?: string }[]
    >;
    disabled?: boolean;
    issues?: { path: string[]; message: string }[];
    preserveRawNumber?: boolean;
    defaultsAsPlaceholders?: boolean;
    showResetButtons?: boolean;
  }>(),
  { preserveRawNumber: true, defaultsAsPlaceholders: true, showResetButtons: true },
);

const emit = defineEmits<{
  edit: [path: string[], value: unknown];
  reset: [path: string[]];
  referenceAction: [path: string[], id: string];
  secretInput: [path: string[], value: string];
  secret: [path: string[], action: "set" | "clear", value?: string];
}>();

const idPrefix = useId();
const fieldId = (path: string[]) => idPrefix + "-" + settingKey(path);

const rows = computed(() => schemaSectionRows(props.schema, props.values));
const rowDragTargets = computed(() => {
  const targets: (
    | { group: string; path: string[]; index: number; isFirst: boolean; isLast: boolean }
    | undefined
  )[] = [];
  let active:
    | { group: string; path: string[]; prefix: string[]; index: number }
    | undefined;
  for (const row of rows.value) {
    if (row.arrayEntry) {
      const group = settingKey(row.arrayEntry.path);
      active = {
        group,
        path: row.arrayEntry.path,
        prefix: [...row.arrayEntry.path, String(row.arrayEntry.index)],
        index: row.arrayEntry.index,
      };
      targets.push({
        group,
        path: active.path,
        index: active.index,
        isFirst: true,
        isLast: false,
      });
      continue;
    }
    if (
      active &&
      row.path.length >= active.prefix.length &&
      active.prefix.every((segment, idx) => row.path[idx] === segment)
    ) {
      targets.push({
        group: active.group,
        path: active.path,
        index: active.index,
        isFirst: false,
        isLast: false,
      });
    } else {
      active = undefined;
      targets.push(undefined);
    }
  }
  for (let i = 0; i < targets.length; i += 1) {
    const current = targets[i];
    const next = targets[i + 1];
    if (
      current &&
      (!next || next.group !== current.group || next.index !== current.index)
    ) {
      current.isLast = true;
    }
  }
  return targets;
});
const { startDrag: startArrayDrag, dropClasses: arrayDropClasses } =
  useArrayDragReorder((group, from, to) => {
    const target = rowDragTargets.value.find((item) => item?.group === group);
    if (target) moveTo(target.path, from, to);
  });

function arrayItems(path: string[]) {
  const value = settingValue(props.values, path);
  return Array.isArray(value) ? [...value] : [];
}
function add(row: SectionRow) {
  const items = arrayItems(row.path);
  items.push(initialSettingValue(row.schema.item!));
  emit("edit", row.path, items);
}
function duplicate(row: SectionRow) {
  if (!row.arrayEntry) return;
  const { path, index } = row.arrayEntry;
  const items = arrayItems(path);
  const itemSchema = settingAt(props.schema, props.values, path)?.item;
  const copy = itemSchema
    ? cloneValueWithoutSecrets(itemSchema, items[index])
    : items[index];
  items.splice(
    index + 1,
    0,
    copy === undefined ? initialSettingValue(row.schema) : copy,
  );
  emit("edit", path, items);
}
function remove(row: SectionRow) {
  if (!row.arrayEntry) return;
  const items = arrayItems(row.arrayEntry.path);
  items.splice(row.arrayEntry.index, 1);
  emit("edit", row.arrayEntry.path, items);
}
function moveTo(path: string[], index: number, next: number) {
  const items = arrayItems(path);
  if (next < 0 || next >= items.length || index === next) return;
  items.splice(next, 0, ...items.splice(index, 1));
  emit("edit", path, items);
}
function move(row: SectionRow, offset: number) {
  if (!row.arrayEntry) return;
  moveTo(row.arrayEntry.path, row.arrayEntry.index, row.arrayEntry.index + offset);
}
function variant(row: SectionRow, next: string) {
  if (row.variant) {
    if (!next) {
      emit("reset", row.path);
      return;
    }
    emit(
      "edit",
      row.path,
      applyVariantChange(row.schema, settingValue(props.values, row.path), next),
    );
    return;
  }
  emit(
    "edit",
    row.path,
    initialSettingValue(
      row.schema.options![Number(next)]!,
    ),
  );
}
function toggleChecked(toggle: NonNullable<SectionRow["toggle"]>): boolean {
  const raw = settingValue(props.overrides ?? props.values, toggle.path);
  if (raw !== undefined) return raw === true;
  if (props.defaultsAsPlaceholders) return false;
  return toggle.active;
}
function toggleIndeterminate(toggle: NonNullable<SectionRow["toggle"]>): boolean {
  return (
    props.defaultsAsPlaceholders &&
    settingValue(props.overrides ?? props.values, toggle.path) === undefined
  );
}
function fieldValue(path: string[]) {
  return settingValue(props.overrides ?? props.values, path);
}
function editField(path: string[], value: unknown) {
  if (props.defaultsAsPlaceholders && (value === "" || value === undefined)) {
    emit("reset", path);
  } else {
    emit("edit", path, value);
  }
}
const issuesFor = (path: string[]) =>
  props.issues?.filter(
    (issue) => settingKey(issue.path) === settingKey(path),
  ) ?? [];
</script>
<template>
  <div
    data-drag-container
    class="scrollbar-thin min-h-0 flex-1 overflow-y-auto"
    aria-label="分区配置表单"
  >
    <div
      v-for="(row, rowIndex) in rows"
      :key="row.kind + settingKey(row.path)"
      :data-setting-path="settingKey(row.path)"
      :data-drag-group="rowDragTargets[rowIndex]?.group"
      :data-drag-index="rowDragTargets[rowIndex]?.index"
      class="border-b border-border-default px-3 py-2 transition-[opacity,box-shadow]"
      :class="
        rowDragTargets[rowIndex]
          ? arrayDropClasses(
              rowDragTargets[rowIndex]!.group,
              rowDragTargets[rowIndex]!.index,
              {
                allowBefore: rowDragTargets[rowIndex]!.isFirst,
                allowAfter: rowDragTargets[rowIndex]!.isLast,
              },
            )
          : []
      "
    >
      <div
        v-if="row.kind === 'heading' || row.kind === 'array'"
        class="flex flex-wrap items-center gap-2"
      >
        <button
          v-if="row.arrayEntry"
          type="button"
          title="拖动调整顺序"
          aria-label="拖动调整顺序"
          data-drag-handle
          class="flex shrink-0 touch-none items-center rounded p-0.5 text-text-muted enabled:cursor-grab enabled:hover:text-text-primary active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-35"
          :disabled="disabled || arrayItems(row.arrayEntry.path).length <= 1"
          @pointerdown="
            startArrayDrag(
              settingKey(row.arrayEntry.path),
              row.arrayEntry.index,
              $event,
            )
          "
        >
          <GripVertical :size="14" />
        </button>
        <input
          v-if="row.toggle"
          :id="fieldId(row.toggle.path)"
          type="checkbox"
          class="cursor-pointer accent-accent"
          :aria-label="row.title + ' 开关'"
          :checked="toggleChecked(row.toggle)"
          :indeterminate="toggleIndeterminate(row.toggle)"
          :title="row.toggle.title"
          :disabled="disabled"
          @change="
            emit(
              'edit',
              row.toggle.path,
              ($event.target as HTMLInputElement).checked,
            )
          "
        />
        <div class="min-w-0 flex-1">
          <h3 class="truncate text-sm font-medium">{{ row.title }}</h3>
          <p v-if="row.preview" class="truncate text-xs text-text-muted">
            {{ row.preview }}
          </p>
        </div>
        <WorkbenchButton
          v-if="showResetButtons && row.toggle"
          label="恢复默认"
          size="sm"
          variant="secondary"
          :disabled="disabled"
          @click="emit('reset', row.toggle.path)"
        />
        <template v-if="row.arrayEntry"
          ><WorkbenchButton
            label="上移"
            size="sm"
            :disabled="disabled || row.arrayEntry.index === 0"
            @click="move(row, -1)" /><WorkbenchButton
            label="下移"
            size="sm"
            :disabled="
              disabled ||
              row.arrayEntry.index >= arrayItems(row.arrayEntry.path).length - 1
            "
            @click="move(row, 1)" /><WorkbenchButton
            label="复制"
            size="sm"
            variant="secondary"
            :disabled="disabled"
            @click="duplicate(row)" /><WorkbenchButton
            label="删除此项"
            size="sm"
            variant="danger"
            :disabled="disabled"
            @click="remove(row)"
        /></template>
        <WorkbenchButton
          v-if="row.kind === 'array' && row.schema.item"
          label="新增条目"
          size="sm"
          :disabled="disabled"
          @click="add(row)"
        />
      </div>
      <div
        v-else-if="row.kind === 'field'"
        class="flex flex-wrap items-start gap-x-4 gap-y-2"
      >
        <label
          :for="fieldId(row.path)"
          :title="row.schema.description"
          class="min-w-[min(100%,10rem)] flex-1 text-sm"
          >{{ row.title }}</label
        >
        <div class="min-w-[min(100%,12rem)] flex-1">
          <SchemaSecretInput
            v-if="row.schema.secret && secrets !== undefined"
            redacted
            :input-id="fieldId(row.path)"
            :is-set="ownProperty(secrets, settingKey(row.path))"
            :draft-value="secretInputs?.[settingKey(row.path)]"
            :disabled="disabled"
            @update:draft-value="(value) => emit('secretInput', row.path, value)"
            @commit="(value) => emit('secret', row.path, 'set', value)"
            @clear="emit('secret', row.path, 'clear')"
          />
          <SchemaSecretInput
            v-else-if="row.schema.secret"
            :input-id="fieldId(row.path)"
            :model-value="fieldValue(row.path)"
            :disabled="disabled"
            @update:model-value="(value) => editField(row.path, value)"
          />
          <SchemaReferenceField
            v-else-if="row.schema.reference"
            :id="fieldId(row.path)"
            :path="row.path"
            :schema="row.schema"
            :values="values"
            :model-value="fieldValue(row.path)"
            :default-value="settingValue(values, row.path) ?? row.schema.defaultValue"
            :defaults-as-placeholders="defaultsAsPlaceholders"
            :disabled="disabled"
            :reference-options="referenceOptions"
            :reference-actions="referenceActions"
            @update:model-value="editField(row.path, $event)"
            @action="emit('referenceAction', row.path, $event)"
          />
          <SchemaField
            v-else
            :schema="row.schema"
            :single-line="!row.schema.multiline"
            :input-id="fieldId(row.path)"
            :model-value="fieldValue(row.path)"
            :inherited="
              defaultsAsPlaceholders
                ? undefined
                : settingValue(values, row.path)
            "
            :default-value="row.schema.defaultValue"
            :disabled="disabled"
            :preserve-raw-number="preserveRawNumber"
            :default-presentation="
              defaultsAsPlaceholders ? 'placeholder' : 'value'
            "
            @update:model-value="(value) => editField(row.path, value)"
          />
        </div>
        <WorkbenchButton
          v-if="showResetButtons && !row.schema.secret"
          label="恢复默认"
          size="sm"
          variant="secondary"
          :disabled="disabled"
          @click="emit('reset', row.path)"
        />
      </div>
      <label
        v-else-if="row.kind === 'variant' && row.variant"
        class="flex items-center gap-3 text-sm"
        >{{ row.variant.label
        }}<WorkbenchSelect
          class="min-w-0 flex-1"
          :label="row.variant.label"
          :disabled="disabled"
          :model-value="row.variant.current ?? ''"
          :options="row.variant.options.map(option => ({ ...option, disabled: option.disabled && row.variant?.current !== option.value }))"
          :placeholder="row.variant.optional ? '未设置' : undefined"
          @update:model-value="variant(row, $event)"
        /></label
      >
      <label
        v-else-if="row.kind === 'variant'"
        class="flex items-center gap-3 text-sm"
        >{{ row.title
        }}<WorkbenchSelect
          class="min-w-0 flex-1"
          :label="row.title"
          :disabled="disabled"
          :model-value="String(row.schema.options?.indexOf(settingBranch(row.schema, settingValue(values, row.path))) ?? '')"
          :options="row.schema.options?.map((option, index) => ({ value: String(index), label: option.title ?? option.kind, disabled: option.disabled }))"
          @update:model-value="variant(row, $event)"
        /></label
      >
      <div
        v-else-if="row.kind === 'invalid'"
        role="alert"
        class="flex items-center gap-2 text-sm text-danger"
      >
        <span
          >{{ row.title }}：值应为{{
            row.schema.kind === "array" ? "数组" : "对象"
          }}，当前输入已保留。</span
        ><WorkbenchButton
          v-if="showResetButtons"
          label="恢复默认"
          size="sm"
          :disabled="disabled"
          @click="emit('reset', row.path)"
        />
      </div>
      <p v-else role="alert" class="text-sm text-text-muted">
        {{ row.title }}：分区表单暂不支持
        {{
          row.schema.secret
            ? "秘密字段"
            : row.schema.reference
              ? "引用字段"
              : row.schema.kind
        }}，请使用页面式编辑器。
      </p>
      <template v-if="row.toggle">
        <p
          v-for="issue in issuesFor(row.toggle.path)"
          :key="issue.message"
          role="alert"
          class="mt-1 text-xs text-danger"
        >
          {{ issue.message }}
        </p>
      </template>
      <p
        v-for="issue in issuesFor(row.path)"
        :key="issue.message"
        role="alert"
        class="mt-1 text-xs text-danger"
      >
        {{ issue.message }}
      </p>
    </div>
  </div>
</template>
