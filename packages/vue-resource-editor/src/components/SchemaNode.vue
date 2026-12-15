<script setup lang="ts">
import { ref, computed, nextTick, onBeforeUnmount, useId, watch } from "vue";
import {
  applyVariantChange,
  cloneJsonValue,
  cloneValueWithoutSecrets,
  evaluateSchemaPreview,
  initialValueForSchema,
  isObjectToggleActive,
  isPlainObject,
  ownProperty,
  resolveNumberAlternative,
  resolveObjectVariantKey,
  resolveObjectVariantMeta,
} from "@workbench-kit/schema";
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Check, Undo2, Copy, Play, GripVertical } from "@lucide/vue";
import { projectSchemaVariant } from "../schemaVariant";
import SchemaField from "./SchemaField.vue";
import GroupedOptionPicker from "./GroupedOptionPicker.vue";
import { TreeNodeShell } from "@workbench-kit/vue-workbench";
import type { EditorFeatures, EditorRecordMutationEvent, EditorNodeAction, EditorNodeActions, UiNode } from "../types";
import { canUnsetNodeValue, deepEqual, removeValueAtPathAndPrune, type PathSegment } from "../editorState";
import { compareRecordKeys, nextDuplicateRecordKey, settingKey } from "../settingsPages";
import { useArrayDragReorder } from "../composables/useArrayDragReorder";

import { partitionTreeIssues, useTreeFocusRequest, type TreeIssue } from "../composables/treeFeedback";

type HeaderAction = EditorNodeAction;
type HeaderActionIcon = EditorNodeAction["icon"];

const props = defineProps<{
  /** 当前节点的 UI tree。 */
  node: UiNode;
  /** 当前节点在父对象中的 key，用于标题和路径展示。 */
  fieldKey?: string;
  /** 当前节点的草稿值。 */
  modelValue: unknown;
  /** 参考层或继承值，用于显示 reference backdrop。 */
  inherited?: unknown;
  /** schema 默认值，用于当前层和参考层都未定义时展示。 */
  defaultValue?: unknown;
  /** 已保存的当前层值，用于 dirty 判断。 */
  storedValue?: unknown;
  /** 最终生效值。 */
  effectiveValue?: unknown;
  /** 当前节点路径。根节点可省略。 */
  path?: PathSegment[];
  issues?: readonly TreeIssue[];
  focusPath?: readonly PathSegment[];
  preserveRawNumber?: boolean;
  /** 后端返回的编辑器功能开关。 */
  editorFeatures?: EditorFeatures;
  /** 当前递归深度。 */
  depth?: number;
  /** true 时禁用本节点及子节点编辑。 */
  disabled?: boolean;
  /** true 时按浏览视图展示本节点及子节点，不渲染可编辑控件。 */
  readOnly?: boolean;
  headerLabel?: string;
  headerDescription?: string;
  headerMeta?: string | number;
  headerActions?: HeaderAction[];
  nodeActions?: EditorNodeActions;
  headerEditing?: boolean;
  headerEditValue?: string;
  headerEditPlaceholder?: string;
  forceHeader?: boolean;
  onHeaderEditSubmit?: (value: string) => void;
  /** record 显式 rename/remove/add 前的可选异步 guard；返回 false 时取消本地变更。 */
  beforeRecordMutation?: (event: EditorRecordMutationEvent) => boolean | Promise<boolean>;
}>();

const emit = defineEmits<{ "update:modelValue": [value: unknown] }>();

const depth = computed(() => props.depth ?? 0);
const path = computed(() => props.path ?? []);
const open = ref(depth.value <= 0); // 若要默认展开n层，改为 depth.value <= n
const inputId = useId();
const nodeElement = ref<HTMLElement | null>(null);
const focusChild = useTreeFocusRequest(() => props.focusPath, () => path.value, () => nodeElement.value, resolveFocus);
const recordMutationPending = ref(false);
const interactionsDisabled = computed(() => props.disabled || props.readOnly || recordMutationPending.value);

function asObj(value: unknown): Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function cloneRecord(value: unknown): Record<string, unknown> {
  return { ...asObj(value) };
}

function emitObjectWithoutUndefined(value: Record<string, unknown>) {
  if (Object.keys(value).length === 0) {
    emit("update:modelValue", undefined);
    return;
  }
  emit("update:modelValue", value);
}

function appendPath(segment: PathSegment): PathSegment[] {
  return [...path.value, segment];
}

const label = computed(() => props.headerLabel ?? props.node.schema.title ?? props.fieldKey ?? "");
const isFieldRow = computed(() => props.node.kind === "field" || (props.node.kind === "group" && !!props.node.schema.dynamicRef));
const fieldHasLabelTarget = computed(() =>
  !props.readOnly && props.node.schema.kind !== "literal" && props.node.schema.kind !== "enum-set"
);
const description = computed(() => props.headerDescription ?? props.node.schema.description);
const headerMeta = computed(() => {
  if (props.headerMeta !== undefined) {
    return props.headerMeta;
  }
  if (props.node.kind === "array") {
    return displayedItems.value.length;
  }
  if (props.node.kind === "record") {
    return recordEntries.value.length;
  }
  return undefined;
});
const headerActions = computed(() => props.headerActions ?? []);
const showNodeHeader = computed(() => {
  if (props.forceHeader) {
    return true;
  }
  if (props.headerEditing) {
    return true;
  }
  return label.value.trim().length > 0 || mergedHeaderActions.value.length > 0 || headerMeta.value !== undefined;
});
const showGroupHeader = computed(() => (depth.value > 0 || !!groupToggleChild.value) && showNodeHeader.value);
const showFieldHeader = computed(() => showNodeHeader.value);
const groupBaseValue = computed(() =>
  props.effectiveValue !== undefined
    ? props.effectiveValue
    : props.inherited !== undefined
      ? props.inherited
      : props.defaultValue
);
const groupCurrentValue = computed(() => {
  if (props.modelValue === undefined) return groupBaseValue.value;
  if (isPlainObject(props.modelValue) && isPlainObject(groupBaseValue.value)) {
    return { ...groupBaseValue.value, ...props.modelValue };
  }
  return props.modelValue;
});
const nodePreview = computed(() => evaluateSchemaPreview(props.node.schema, groupCurrentValue.value));
const groupToggleKey = computed(() =>
  props.node.kind === "group" ? props.node.schema.toggleField : undefined
);
const groupToggleChild = computed(() =>
  groupToggleKey.value && props.node.kind === "group"
    ? props.node.children[groupToggleKey.value]
    : undefined
);
const groupToggleActive = computed(() =>
  !groupToggleKey.value || isObjectToggleActive(props.node.schema, groupCurrentValue.value, props.modelValue)
);
const groupVariantKey = computed(() =>
  props.node.kind === "group" && props.node.schema.variantBy
    ? resolveObjectVariantKey(props.node.schema, groupCurrentValue.value)
    : undefined
);
const groupVariantInfo = computed(() => {
  if (props.node.kind !== "group" || !groupToggleActive.value) return undefined;
  return resolveObjectVariantMeta(props.node.schema, groupCurrentValue.value);
});
const visibleGroupChildren = computed(() => {
  if (props.node.kind !== "group") return {};
  if (groupToggleKey.value && !groupToggleActive.value) return {};
  if (props.node.schema.variantBy && props.node.schema.optional && groupCurrentValue.value === undefined) {
    return {};
  }
  const branch = groupVariantKey.value
    ? ownProperty(props.node.variants, groupVariantKey.value)
    : undefined;
  const merged = branch?.children ? { ...props.node.children, ...branch.children } : props.node.children;
  return Object.fromEntries(
    Object.entries(merged).filter(
      ([key]) => key !== groupToggleKey.value && key !== props.node.schema.variantBy,
    ),
  );
});
const hasGroupBody = computed(() =>
  !!groupVariantInfo.value || Object.keys(visibleGroupChildren.value).length > 0
);
// 子节点只接收本分支的错误。被开关或变体隐藏的字段在父节点展示。
const issuesByChild = computed(() => partitionTreeIssues(path.value, props.issues ?? []));
const toggleIssueKey = computed(() =>
  !isFieldRow.value && showGroupHeader.value && groupToggleChild.value ? groupToggleKey.value : undefined
);
const variantIssueKey = computed(() =>
  !isFieldRow.value && groupVariantInfo.value && props.node.schema.variantBy !== toggleIssueKey.value
    ? props.node.schema.variantBy
    : undefined
);
const unionIssueKey = computed(() =>
  props.node.kind === "union" ? props.node.schema.discriminator : undefined
);
const toggleIssues = computed(() => toggleIssueKey.value ? issuesByChild.value.children.get(toggleIssueKey.value) : undefined);
const variantIssues = computed(() => variantIssueKey.value ? issuesByChild.value.children.get(variantIssueKey.value) : undefined);
const toggleErrorId = computed(() =>
  props.issues?.length && toggleIssues.value?.length ? inputId + "-toggle-errors" : undefined
);
const variantErrorId = computed(() =>
  props.issues?.length && variantIssues.value?.length ? inputId + "-variant-errors" : undefined
);
const unionBranchIssues = computed(() => {
  if (!props.issues?.length) return undefined;
  const { children } = issuesByChild.value;
  if (!children.size) return undefined;
  const issues: TreeIssue[] = [];
  for (const [key, bucket] of children) {
    if (key !== unionIssueKey.value) issues.push(...bucket);
  }
  return issues.length ? issues : undefined;
});
const localIssues = computed(() => {
  const { children, local } = issuesByChild.value;
  if (!children.size) return local;
  const result = [...local];
  for (const [key, issues] of children) {
    if (key === toggleIssueKey.value || key === variantIssueKey.value) continue;
    if (key === unionIssueKey.value || !hasRenderedChild(key)) result.push(...issues);
  }
  return result;
});
const errorId = computed(() => props.issues?.length && localIssues.value.length ? inputId + "-errors" : undefined);
const isCollapsed = computed(() => !open.value && (
  props.node.kind === "array" || props.node.kind === "record" || (showGroupHeader.value && hasGroupBody.value)
));
const collapsedErrors = computed(() => isCollapsed.value
  ? issuesByChild.value.descendants + issuesByChild.value.local.length - localIssues.value.length
    - (toggleIssues.value?.length ?? 0) - (variantIssues.value?.length ?? 0)
  : 0);

const feedbackId = computed(() => errorId.value ?? (props.issues?.length && collapsedErrors.value ? inputId + "-errors" : undefined));
const groupHeaderFeedbackId = computed(() =>
  props.issues?.length
    ? [feedbackId.value, !open.value ? variantErrorId.value : undefined].filter(Boolean).join(" ") || undefined
    : undefined
);

function hasRenderedChild(key: string) {
  switch (props.node.kind) {
    case "group": return !props.node.schema.dynamicRef && Object.hasOwn(visibleGroupChildren.value, key);
    case "array": return /^(0|[1-9]\d*)$/.test(key) && Number(key) < displayedItems.value.length;
    case "record": return Object.hasOwn(displayedRecord.value, key);
    case "union": return !!activeUnionNode.value;
    default: return false;
  }
}

async function resolveFocus(target: readonly PathSegment[], signal: AbortSignal): Promise<HTMLElement | undefined> {
  const root = nodeElement.value;
  if (!root || signal.aborted) return;
  const next = target[path.value.length];
  let id = inputId;
  if (next !== undefined) {
    const key = String(next);
    if (key === groupToggleKey.value) id += "-toggle";
    else if (key === props.node.schema.variantBy && groupVariantInfo.value) {
      if (!open.value) {
        open.value = true;
        await nextTick();
      }
      id += "-variant";
    } else if (hasRenderedChild(key) && !(props.node.kind === "union" && key === props.node.schema.discriminator)) {
      if (!open.value) {
        open.value = true;
        await nextTick();
      }
      if (signal.aborted || nodeElement.value !== root) return;
      const child = focusChild(props.node.kind === "union" ? null : key, target, signal);
      if (child) return child;
    }
  }
  if (id === inputId && isFieldRow.value && props.node.schema.dynamicRef && !interactionsDisabled.value && !signal.aborted) {
    const waiting = waitForOptions(root, signal);
    if (waiting) await waiting;
  }
  if (signal.aborted || nodeElement.value !== root) return;
  if (id === inputId && props.node.kind === "group" && !isFieldRow.value && !showGroupHeader.value) return root;

  const tree = root.getRootNode();
  const byId = tree instanceof Document || tree instanceof DocumentFragment ? tree.getElementById(id) : null;
  const control = byId && root.contains(byId) ? byId : root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
  const primary = control?.tagName === "FIELDSET" ? control.querySelector<HTMLElement>("input:enabled") : control;
  return primary && !primary.matches(":disabled") ? primary : root;
}

let stopWaitingForOptions: (() => void) | undefined;
onBeforeUnmount(() => stopWaitingForOptions?.());

function waitForOptions(root: HTMLElement, signal: AbortSignal) {
  const pending = () => root.querySelector("[data-schema-options-pending]");
  if (!pending()) return;
  return new Promise<void>(resolve => {
    const observer = new MutationObserver(() => {
      if (!pending()) finish();
    });
    function finish() {
      observer.disconnect();
      signal.removeEventListener("abort", finish);
      stopWaitingForOptions = undefined;
      resolve();
    }
    stopWaitingForOptions = finish;
    signal.addEventListener("abort", finish, { once: true });
    observer.observe(root, { childList: true, subtree: true });
  });
}
function onGroupVariantSelect(event: Event) {
  if (interactionsDisabled.value || props.node.kind !== "group") return;
  const next = (event.target as HTMLSelectElement).value || undefined;
  if (next === undefined) {
    emit("update:modelValue", undefined);
    return;
  }
  const base = props.modelValue !== undefined ? props.modelValue : props.effectiveValue;
  emit("update:modelValue", applyVariantChange(props.node.schema, base, next));
}
const headerEditDraft = ref(props.headerEditValue ?? label.value);

watch(
  () => [props.headerEditing, props.headerEditValue, label.value] as const,
  ([editing, editValue, nextLabel]) => {
    if (editing) {
      headerEditDraft.value = editValue ?? nextLabel;
    }
  },
  { immediate: true }
);

function actionIcon(icon: HeaderActionIcon) {
  switch (icon) {
    case "trash":
      return Trash2;
    case "up":
      return ArrowUp;
    case "down":
      return ArrowDown;
    case "pencil":
      return Pencil;
    case "check":
      return Check;
    case "restore":
      return Undo2;
    case "copy":
      return Copy;
    case "play":
      return Play;
  }
}

function submitHeaderEdit() {
  props.onHeaderEditSubmit?.(headerEditDraft.value);
}

function onHeaderEditBlur() {
  submitHeaderEdit();
}

function onHeaderEditEnter(event: Event) {
  submitHeaderEdit();
  (event.target as HTMLInputElement).blur();
}

function onHeaderActionClick(action: HeaderAction) {
  if (action.submitEdit) {
    submitHeaderEdit();
    return;
  }
  action.onClick();
}
function childInheritedValue(key: string): unknown {
  return asObj(props.inherited)[key];
}

function childDefaultValue(key: string): unknown {
  return asObj(props.defaultValue)[key];
}

function childStoredValue(key: string): unknown {
  return asObj(props.storedValue)[key];
}

function childEffectiveValue(key: string): unknown {
  return asObj(props.effectiveValue)[key];
}

const currentPathDirty = computed(() => !props.readOnly && !deepEqual(props.modelValue, props.storedValue));
const showReferenceTone = computed(() => !props.readOnly && !!props.editorFeatures?.showReferenceBackdrop);
const canUnsetCurrentValue = computed(() =>
  canUnsetNodeValue({
    unsetMode: props.editorFeatures?.unsetMode ?? "disabled",
    schemaOptional: props.node.schema.optional,
    path: path.value,
    modelValue: props.modelValue
  })
);
const showLocalValue = computed(() =>
  showReferenceTone.value
  && path.value.length > 0
  && props.modelValue !== undefined
);

function unsetCurrentValue() {
  const next = removeValueAtPathAndPrune(props.modelValue, []);
  emit("update:modelValue", next);
}

const unsetActionTitle = computed(() => {
  if (
    props.editorFeatures?.unsetActionLabel
    && (props.inherited !== undefined || props.editorFeatures.showReferenceBackdrop)
  ) {
    return props.editorFeatures.unsetActionLabel;
  }
  return "删除此项";
});

const nodeClasses = computed(() => (
  showLocalValue.value ? "editor-node-layered-local" : ""
));

const labelClasses = computed(() => [
  "tree-label",
  "text-small",
  showLocalValue.value ? "font-bold" : "font-medium",
  currentPathDirty.value ? "tree-label-dirty" : ""
].filter(Boolean).join(" "));

const mergedHeaderActions = computed<HeaderAction[]>(() => {
  const next = [...headerActions.value, ...(props.nodeActions?.({ node: props.node, path: path.value, value: props.modelValue }) ?? [])];
  if (canUnsetCurrentValue.value && !interactionsDisabled.value) {
    next.unshift({
      key: `unset-${path.value.join(".") || "root"}`,
      icon: "restore",
      title: unsetActionTitle.value,
      onClick: unsetCurrentValue
    });
  }
  return next;
});

function onGroupChildUpdate(key: string, childValue: unknown) {
  const current = cloneRecord(props.modelValue);
  if (childValue === undefined) {
    delete current[key];
  } else {
    current[key] = childValue;
  }
  emitObjectWithoutUndefined(current);
}

const items = computed(() => asArr(props.modelValue));
const inheritedItems = computed(() => asArr(props.inherited));
const defaultItems = computed(() => asArr(props.defaultValue));
const storedItems = computed(() => asArr(props.storedValue));
const effectiveItems = computed(() => asArr(props.effectiveValue));
const displayedItems = computed(() => props.modelValue !== undefined ? items.value : effectiveItems.value);

function isComplexNode(node: UiNode): boolean {
  return node.kind !== "field";
}

const editingRecordKey = ref<string | null>(null);

function inheritedArrayItem(index: number): unknown {
  return inheritedItems.value[index];
}

function defaultArrayItem(index: number): unknown {
  return defaultItems.value[index];
}

function storedArrayItem(index: number): unknown {
  return storedItems.value[index];
}

function effectiveArrayItem(index: number): unknown {
  return effectiveItems.value[index];
}

function onArrayItemUpdate(index: number, childValue: unknown) {
  const next = [...displayedItems.value];
  next[index] = childValue;
  emit("update:modelValue", next);
}

function initialNodeValue(node: UiNode): unknown {
  if (props.editorFeatures?.initializeFromDefaults && node.schema.hasDefault) return cloneJsonValue(node.schema.defaultValue);
  if (node.kind === "group" && node.schema.variantBy && node.schema.variants) {
    return initialValueForSchema(node.schema);
  }
  if (node.kind !== "union" || !node.schema.discriminator) return null;
  if (node.schema.hasDefault) return cloneJsonValue(node.schema.defaultValue);
  return node.options[0] ? projectSchemaVariant(node.options[0], {}) : null;
}

function addArrayItem() {
  const value = props.node.kind === "array" ? initialNodeValue(props.node.item) : null;
  emit("update:modelValue", [...displayedItems.value, value]);
}

function removeArrayItem(index: number) {
  const next = [...displayedItems.value];
  next.splice(index, 1);
  emit("update:modelValue", next);
}

const arrayDragGroup = computed(() => settingKey(path.value.map(String)));
const { startDrag: startArrayDrag, dropClasses: arrayDropClasses } = useArrayDragReorder((group, from, to) => {
  if (group === arrayDragGroup.value) moveArrayItemTo(from, to);
});

function moveArrayItemTo(index: number, targetIndex: number) {
  if (targetIndex < 0 || targetIndex >= displayedItems.value.length || targetIndex === index) return;
  const next = [...displayedItems.value];
  const [entry] = next.splice(index, 1);
  next.splice(targetIndex, 0, entry);
  emit("update:modelValue", next);
}

function moveArrayItem(index: number, offset: -1 | 1) {
  moveArrayItemTo(index, index + offset);
}

function duplicateArrayItem(index: number) {
  const next = [...displayedItems.value];
  const itemSchema = props.node.kind === "array" ? props.node.item.schema : undefined;
  const copy = itemSchema
    ? cloneValueWithoutSecrets(itemSchema, next[index])
    : cloneJsonValue(next[index]);
  next.splice(index + 1, 0, copy === undefined ? null : copy);
  emit("update:modelValue", next);
}

const displayedRecord = computed(() => props.modelValue !== undefined ? asObj(props.modelValue) : asObj(props.effectiveValue));
const recordEntries = computed(() =>
  Object.entries(displayedRecord.value).sort(([a], [b]) => compareRecordKeys(a, b)),
);
const inheritedRecord = computed(() => asObj(props.inherited));
const defaultRecord = computed(() => asObj(props.defaultValue));
const storedRecord = computed(() => asObj(props.storedValue));
const effectiveRecord = computed(() => asObj(props.effectiveValue));

function inheritedRecordValue(key: string): unknown {
  return inheritedRecord.value[key];
}

function defaultRecordValue(key: string): unknown {
  return defaultRecord.value[key];
}

function storedRecordValue(key: string): unknown {
  return storedRecord.value[key];
}

function effectiveRecordValue(key: string): unknown {
  return effectiveRecord.value[key];
}

function onRecordValueUpdate(key: string, childValue: unknown) {
  const next = cloneRecord(displayedRecord.value);
  if (childValue === undefined) {
    delete next[key];
  } else {
    next[key] = childValue;
  }
  emitObjectWithoutUndefined(next);
}

function addRecordEntry() {
  return commitRecordMutation({ kind: "add", path: [...path.value] }, () => {
    const next = cloneRecord(displayedRecord.value);
    let index = Object.keys(next).length + 1;
    let key = `key_${index}`;
    while (key in next) {
      index += 1;
      key = `key_${index}`;
    }
    next[key] = props.node.kind === "record" ? initialNodeValue(props.node.value) : null;
    emit("update:modelValue", next);
  });
}

async function removeRecordEntry(key: string) {
  await commitRecordMutation({ kind: "remove", path: [...path.value], key }, () => {
    const next = cloneRecord(displayedRecord.value);
    delete next[key];
    emitObjectWithoutUndefined(next);
  });
}

function duplicateRecordEntry(key: string) {
  const next = cloneRecord(displayedRecord.value);
  const valueSchema = props.node.kind === "record" ? props.node.value.schema : undefined;
  const copy = valueSchema
    ? cloneValueWithoutSecrets(valueSchema, next[key])
    : cloneJsonValue(next[key]);
  const newKey = nextDuplicateRecordKey(next, key);
  next[newKey] = copy === undefined ? {} : copy;
  emit("update:modelValue", next);
}

async function renameRecordKey(oldKey: string, rawKey: string) {
  const trimmedKey = rawKey.trim();
  if (!trimmedKey || trimmedKey === oldKey) return;

  const entries = recordEntries.value.map(([key, value]) => [key, value] as const);
  if (entries.some(([key]) => key === trimmedKey)) return;

  await commitRecordMutation({
    kind: "rename",
    path: [...path.value],
    key: oldKey,
    nextKey: trimmedKey
  }, () => {
    const renamed = entries.map(([key, value]) => (key === oldKey ? [trimmedKey, value] : [key, value]));
    emit("update:modelValue", Object.fromEntries(renamed));
    editingRecordKey.value = null;
  });
}

async function commitRecordMutation(event: EditorRecordMutationEvent, commit: () => void): Promise<void> {
  if (recordMutationPending.value) return;
  recordMutationPending.value = true;
  try {
    if (props.beforeRecordMutation && !await props.beforeRecordMutation(event)) return;
    commit();
  } catch {
    // Guard 拒绝或失败时保持原值；业务层负责展示具体错误。
  } finally {
    recordMutationPending.value = false;
  }
}

function recordHeaderActions(key: string): HeaderAction[] {
  return [
    editingRecordKey.value === key
      ? {
          key: `record-confirm-${key}`,
          icon: "check",
          title: "确认重命名",
          submitEdit: true,
          onClick: () => {}
        }
      : {
          key: `record-rename-${key}`,
          icon: "pencil",
          title: "重命名",
          onClick: () => {
            editingRecordKey.value = key;
          }
        },
    {
      key: `record-copy-${key}`,
      icon: "copy",
      title: "复制",
      onClick: () => duplicateRecordEntry(key)
    },
    {
      key: `record-remove-${key}`,
      icon: "trash",
      title: "删除",
      danger: true,
      onClick: () => removeRecordEntry(key)
    }
  ];
}

const unionOptions = computed(() => (props.node.kind === "union" ? props.node.options : []));
const selectedUnionIdx = ref(0);
const displayedUnionValue = computed(() =>
  props.modelValue !== undefined
    ? props.modelValue
    : props.effectiveValue !== undefined
      ? props.effectiveValue
      : props.defaultValue
);
const inheritedDiscriminator = computed(() => {
  const key = props.node.schema.discriminator;
  if (!key) return undefined;
  for (const value of [props.modelValue, props.effectiveValue, props.inherited, props.defaultValue]) {
    if (isPlainObject(value) && value[key] !== undefined) return value[key];
  }
  return undefined;
});
const matchedUnionIdx = computed(() => unionOptions.value.findIndex((option) => {
  const discriminator = props.node.schema.discriminator;
  const value = displayedUnionValue.value;
  if (discriminator && option.kind === "group") {
    const field = option.children[discriminator];
    return field ? nodeMatchesValue(field.node, inheritedDiscriminator.value) : false;
  }
  return nodeMatchesValue(option, value);
}));
const activeUnionIdx = computed(() => {
  if (props.readOnly || props.node.schema.discriminator) {
    return matchedUnionIdx.value >= 0 ? matchedUnionIdx.value : 0;
  }
  return selectedUnionIdx.value;
});

watch(
  () => [unionOptions.value.length, matchedUnionIdx.value] as const,
  ([optionCount, matchedIdx]) => {
    if (optionCount === 0) {
      selectedUnionIdx.value = 0;
      return;
    }
    if (selectedUnionIdx.value >= optionCount) {
      selectedUnionIdx.value = 0;
    }
    if (selectedUnionIdx.value === 0 && matchedIdx > 0) {
      selectedUnionIdx.value = matchedIdx;
    }
  },
  { immediate: true }
);

function getLeafLiteralLabel(node: UiNode): string | null {
  if (node.kind !== "field") return null;
  if (node.schema.kind === "literal") {
    return String(node.schema.value);
  }
  if (node.schema.kind === "enum" && node.schema.values?.length === 1) {
    return String(node.schema.values[0]);
  }
  return null;
}

function getUnionOptionLabel(node: UiNode, index: number): string {
  if (node.schema.title?.trim()) {
    return node.schema.title;
  }

  if (node.kind === "field") {
    return getLeafLiteralLabel(node) ?? node.schema.kind;
  }

  if (node.kind === "group") {
    const discriminatorKeys = ["type", "kind", "mode", "name"];
    for (const key of discriminatorKeys) {
      const child = node.children[key];
      if (!child) continue;
      const label = getLeafLiteralLabel(child.node);
      if (label) return label;
    }
  }

  return `选项 ${index + 1}`;
}

function nodeMatchesValue(node: UiNode, value: unknown): boolean {
  switch (node.kind) {
    case "field":
      return fieldSchemaMatchesValue(node, value);
    case "group":
      return groupNodeMatchesValue(node, value);
    case "array":
      return Array.isArray(value);
    case "record":
      return isPlainObject(value);
    case "union":
      return node.options.some((option) => nodeMatchesValue(option, value));
  }
}

function fieldSchemaMatchesValue(node: Extract<UiNode, { kind: "field" }>, value: unknown): boolean {
  switch (node.schema.kind) {
    case "literal":
      return value === node.schema.value;
    case "enum":
      return node.schema.values?.includes(value as never) ?? false;
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" || !!resolveNumberAlternative(node.schema, value);
    case "boolean":
      return typeof value === "boolean";
    default:
      return true;
  }
}

function groupNodeMatchesValue(node: Extract<UiNode, { kind: "group" }>, value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  const discriminantChildren = Object.entries(node.children)
    .filter(([, child]) => getLeafLiteralLabel(child.node) !== null);
  if (discriminantChildren.length === 0) return true;
  return discriminantChildren.every(([key, child]) => nodeMatchesValue(child.node, value[key]));
}

const activeUnionNode = computed(() => {
  const node = unionOptions.value[activeUnionIdx.value];
  const discriminator = props.node.schema.discriminator;
  if (!node || node.kind !== "group" || !discriminator) return node;
  return { ...node, children: Object.fromEntries(Object.entries(node.children).filter(([key]) => key !== discriminator)) };
});

const activeUnionDefaultValue = computed(() => {
  const discriminator = props.node.schema.discriminator;
  const option = unionOptions.value[activeUnionIdx.value];
  const rule = props.editorFeatures?.variantInheritance?.find(rule =>
    rule.discriminator === discriminator && rule.path.length === path.value.length && rule.path.every((part, index) => part === path.value[index])
  );
  if (!rule || !discriminator || option?.kind !== "group") return props.defaultValue;
  const field = option.children[discriminator]?.node.schema;
  if (field?.kind !== "literal") return props.defaultValue;
  return { ...asObj(props.defaultValue), [discriminator]: field.value, [rule.settingsKey]: rule.defaults[String(field.value)] };
});

function onUnionValueUpdate(value: unknown) {
  const discriminator = props.node.schema.discriminator;
  const option = unionOptions.value[activeUnionIdx.value];
  if (discriminator && option?.kind === "group" && isPlainObject(value)) {
    const field = option.children[discriminator]?.node.schema;
    if (field?.kind === "literal") {
      emit("update:modelValue", { ...value, [discriminator]: field.value });
      return;
    }
  }
  emit("update:modelValue", value);
}

function onUnionSelect(event: Event) {
  const index = Number((event.target as HTMLSelectElement).value);
  const option = unionOptions.value[index];
  if (interactionsDisabled.value || !option) return;
  selectedUnionIdx.value = index;
  emit("update:modelValue", props.node.schema.discriminator
    ? projectSchemaVariant(option, displayedUnionValue.value ?? {})
    : props.editorFeatures?.initializeFromDefaults && option.schema.hasDefault ? cloneJsonValue(option.schema.defaultValue) : null);
}
</script>

<template>
  <div ref="nodeElement" tabindex="-1" :class="[nodeClasses, { 'editor-field-row flex min-w-0 flex-col items-stretch gap-1 py-1 pr-0': isFieldRow }]">
    <template v-if="isFieldRow">
      <div v-if="showFieldHeader" class="flex min-w-0 items-center justify-between gap-2 py-px">
        <div class="min-w-0 flex flex-1 items-center gap-1">
          <template v-if="headerEditing">
            <input
              class="input-base h-7 min-w-0 flex-1 rounded-md px-2 font-mono text-small"
              v-model="headerEditDraft"
              :placeholder="headerEditPlaceholder ?? '输入名称'"
              :disabled="interactionsDisabled"
              autofocus
              @blur="onHeaderEditBlur"
              @keydown.enter.prevent="onHeaderEditEnter"
            />
          </template>
          <component
            :is="fieldHasLabelTarget ? 'label' : 'span'"
            v-else-if="label"
            :id="inputId + '-label'"
            :for="fieldHasLabelTarget ? inputId : undefined"
            class="min-w-0 flex items-center gap-1 truncate text-small leading-[1.3]" :title="description || label">
            <span :class="[
              currentPathDirty ? 'text-text-accent' : 'text-text-primary',
              showLocalValue ? 'font-bold' : 'font-medium'
            ]">
              {{ label }}
              <span v-if="node.schema.optional" class="ml-px text-text-subtle" aria-hidden="true">?</span>
            </span>
            <span v-if="currentPathDirty" class="editor-dirty-dot" aria-hidden="true"></span>
          </component>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <span v-if="headerMeta !== undefined" class="tree-meta font-mono">{{ headerMeta }}</span>
          <button
            type="button"
            v-for="action in mergedHeaderActions"
            :key="action.key"
            class="flex items-center rounded-sm bg-transparent p-1 text-text-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            :class="action.danger ? 'hover:text-danger' : ''"
            :title="action.title"
            :disabled="interactionsDisabled || action.disabled"
            @click.stop="onHeaderActionClick(action)"
          >
            <component :is="actionIcon(action.icon)" :size="12" :stroke-width="2" />
            <span v-if="action.label" class="ml-1">{{ action.label }}</span>
          </button>
        </div>
      </div>
      <SchemaField
        v-if="node.kind === 'field'"
        :input-id="inputId"
        :label-id="label && !headerEditing ? inputId + '-label' : undefined"
        :error-id="errorId"
        :preserve-raw-number="preserveRawNumber"
        :schema="node.schema"
        :model-value="modelValue"
        :inherited="inherited"
        :default-value="defaultValue"
        :disabled="disabled"
        :read-only="readOnly"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <GroupedOptionPicker
        v-else-if="node.schema.dynamicRef"
        :input-id="inputId"
        :label-id="label && !headerEditing ? inputId + '-label' : undefined"
        :error-id="errorId"
        :dynamic-ref="node.schema.dynamicRef"
        :model-value="modelValue"
        :effective-value="effectiveValue"
        :inherited="inherited"
        :default-value="defaultValue"
        :disabled="disabled"
        :read-only="readOnly"
        @update:model-value="emit('update:modelValue', $event)"
      />
    </template>

    <template v-else-if="node.kind === 'group'">
      <TreeNodeShell
        v-if="showGroupHeader"
        :button-id="inputId"
        :description-id="groupHeaderFeedbackId"
        :collapsible="hasGroupBody"
        :expanded="hasGroupBody && open"
        :child-inset="false"
        @toggle="open = !open"
      >
        <template v-if="groupToggleChild" #leading>
          <input
            :id="inputId + '-toggle'"
            :aria-invalid="toggleErrorId ? true : undefined"
            :aria-describedby="toggleErrorId"
            type="checkbox"
            class="cursor-pointer accent-accent"
            :aria-label="(groupToggleChild.field.title ?? groupToggleChild.node.schema.title ?? label) + ' 开关'"
            :checked="groupToggleActive"
            :disabled="interactionsDisabled"
            @click.stop
            @change="onGroupChildUpdate(groupToggleKey!, ($event.target as HTMLInputElement).checked)"
          />
        </template>
        <template #label>
          <template v-if="headerEditing">
            <input
              v-model="headerEditDraft"
              class="input-base h-7 min-w-0 flex-1 rounded-md px-2 font-mono text-small"
              :placeholder="headerEditPlaceholder ?? '输入名称'"
              :disabled="interactionsDisabled"
              autofocus
              @blur="onHeaderEditBlur"
              @keydown.enter.prevent="onHeaderEditEnter"
              @click.stop
            />
          </template>
          <span v-else :class="labelClasses" :title="description">
            {{ label }}
            <span v-if="currentPathDirty" class="editor-dirty-dot" aria-hidden="true"></span>
          </span>
        </template>
        <template v-if="nodePreview || headerMeta !== undefined" #meta>
          <span v-if="nodePreview" class="tree-meta max-w-48 truncate text-text-muted" :title="nodePreview">{{ nodePreview }}</span>
          <span v-if="headerMeta !== undefined" class="tree-meta">{{ headerMeta }}</span>
        </template>
        <template #actions>
          <button
            type="button"
            v-for="action in mergedHeaderActions"
            :key="action.key"
            class="flex items-center rounded-sm bg-transparent p-1 text-text-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            :class="action.danger ? 'hover:text-danger' : ''"
            :title="action.title"
            :disabled="interactionsDisabled || action.disabled"
            @click.stop="onHeaderActionClick(action)"
          >
            <component :is="actionIcon(action.icon)" :size="12" :stroke-width="2" />
            <span v-if="action.label" class="ml-1">{{ action.label }}</span>
          </button>
        </template>

        <div v-if="hasGroupBody" class="ml-1.5 border-l border-border-default pl-4">
          <div v-if="groupVariantInfo" class="flex items-center gap-2 py-1">
            <span class="text-small text-text-muted">{{ groupVariantInfo.label }}</span>
            <select
              class="input-base min-h-6 max-w-60 px-1.5 py-0.5 text-small"
              :id="inputId + '-variant'"
              :aria-label="groupVariantInfo.label"
              :aria-invalid="variantErrorId ? true : undefined"
              :aria-describedby="variantErrorId"
              :value="groupVariantInfo.currentKey ?? ''"
              :disabled="interactionsDisabled"
              @change="onGroupVariantSelect"
            >
              <option v-if="groupVariantInfo.optional" value="">未设置</option>
              <option
                v-for="opt in groupVariantInfo.options"
                :key="opt.value"
                :value="opt.value"
                :disabled="opt.disabled"
              >
                {{ opt.label }}
              </option>
            </select>
          </div>
          <SchemaNode
            v-for="(child, key) in visibleGroupChildren"
            :key="key"
            :node="child.node"
            :field-key="key"
            :header-label="child.field.title"
            :header-description="child.field.description"
            :model-value="asObj(modelValue)[key]"
            :inherited="childInheritedValue(key)"
            :default-value="childDefaultValue(key)"
            :stored-value="childStoredValue(key)"
            :effective-value="childEffectiveValue(key)"
            :path="appendPath(key)"
            :issues="issues?.length ? issuesByChild.children.get(key) : undefined"
            :editor-features="editorFeatures"
            :preserve-raw-number="preserveRawNumber"
            :depth="depth + 1"
            :disabled="disabled"
            :read-only="readOnly"
            :before-record-mutation="beforeRecordMutation"
            :node-actions="nodeActions"
            @update:model-value="onGroupChildUpdate(key, $event)"
          />
        </div>
      </TreeNodeShell>

      <div v-else>
        <div v-if="groupVariantInfo" class="flex items-center gap-2 py-1">
          <span class="text-small text-text-muted">{{ groupVariantInfo.label }}</span>
          <select
            class="input-base min-h-6 max-w-60 px-1.5 py-0.5 text-small"
            :id="inputId + '-variant'"
            :aria-label="groupVariantInfo.label"
            :aria-invalid="variantErrorId ? true : undefined"
            :aria-describedby="variantErrorId"
            :value="groupVariantInfo.currentKey ?? ''"
            :disabled="interactionsDisabled"
            @change="onGroupVariantSelect"
          >
            <option v-if="groupVariantInfo.optional" value="">未设置</option>
            <option
              v-for="opt in groupVariantInfo.options"
              :key="opt.value"
              :value="opt.value"
              :disabled="opt.disabled"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>
        <SchemaNode
          v-for="(child, key) in visibleGroupChildren"
          :key="key"
          :node="child.node"
          :field-key="key"
          :header-label="child.field.title"
          :header-description="child.field.description"
          :model-value="asObj(modelValue)[key]"
          :inherited="childInheritedValue(key)"
          :default-value="childDefaultValue(key)"
          :stored-value="childStoredValue(key)"
          :effective-value="childEffectiveValue(key)"
          :path="appendPath(key)"
          :issues="issues?.length ? issuesByChild.children.get(key) : undefined"
          :editor-features="editorFeatures"
          :preserve-raw-number="preserveRawNumber"
          :depth="depth + 1"
          :disabled="disabled"
          :read-only="readOnly"
          :before-record-mutation="beforeRecordMutation"
          :node-actions="nodeActions"
          @update:model-value="onGroupChildUpdate(key, $event)"
        />
      </div>
    </template>

    <template v-else-if="node.kind === 'array'">
      <TreeNodeShell :button-id="inputId" :description-id="feedbackId" collapsible :expanded="open" :meta="headerMeta" :child-inset="false" @toggle="open = !open">
        <template #label>
          <template v-if="headerEditing">
            <input
              v-model="headerEditDraft"
              class="input-base h-7 min-w-0 flex-1 rounded-md px-2 font-mono text-small"
              :placeholder="headerEditPlaceholder ?? '输入名称'"
              :disabled="interactionsDisabled"
              autofocus
              @blur="onHeaderEditBlur"
              @keydown.enter.prevent="onHeaderEditEnter"
              @click.stop
            />
          </template>
          <span v-else :class="labelClasses" :title="description">
            {{ label }}
            <span v-if="currentPathDirty" class="editor-dirty-dot" aria-hidden="true"></span>
          </span>
        </template>
        <template #actions>
          <button
            type="button"
            v-for="action in mergedHeaderActions"
            :key="action.key"
            class="flex items-center rounded-sm bg-transparent p-1 text-text-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            :class="action.danger ? 'hover:text-danger' : ''"
            :title="action.title"
            :disabled="interactionsDisabled || action.disabled"
            @click.stop="onHeaderActionClick(action)"
          >
            <component :is="actionIcon(action.icon)" :size="12" :stroke-width="2" />
            <span v-if="action.label" class="ml-1">{{ action.label }}</span>
          </button>
        </template>

        <div data-drag-container class="ml-1.5 border-l border-border-default pl-4">
          <div
            v-for="(item, idx) in displayedItems"
            :key="idx"
            :data-drag-group="arrayDragGroup"
            :data-drag-index="idx"
            class="flex items-start gap-1 py-1 transition-[opacity,box-shadow]"
            :class="arrayDropClasses(arrayDragGroup, idx)"
          >
            <button
              v-if="!interactionsDisabled"
              type="button"
              title="拖动调整顺序"
              aria-label="拖动调整顺序"
              data-drag-handle
              class="mt-1.5 flex shrink-0 touch-none items-center rounded p-0.5 text-text-muted enabled:cursor-grab enabled:hover:text-text-primary active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-35"
              :disabled="displayedItems.length <= 1"
              @pointerdown="startArrayDrag(arrayDragGroup, idx, $event)"
            >
              <GripVertical :size="12" />
            </button>
            <SchemaNode
              :node="node.item"
              :field-key="isComplexNode(node.item) ? undefined : `项目 ${idx + 1}`"
              :header-meta="`#${idx + 1}`"
              :header-actions="interactionsDisabled ? [] : [
                { key: `array-up-${idx}`, icon: 'up', title: '上移', disabled: idx === 0, onClick: () => moveArrayItem(idx, -1) },
                { key: `array-down-${idx}`, icon: 'down', title: '下移', disabled: idx === displayedItems.length - 1, onClick: () => moveArrayItem(idx, 1) },
                { key: `array-copy-${idx}`, icon: 'copy', title: '复制', onClick: () => duplicateArrayItem(idx) },
                { key: `array-remove-${idx}`, icon: 'trash', title: '删除', danger: true, onClick: () => removeArrayItem(idx) }
              ]"
              :header-label="isComplexNode(node.item) ? undefined : `项目 ${idx + 1}`"
              :model-value="items[idx]"
              :inherited="inheritedArrayItem(idx)"
              :default-value="defaultArrayItem(idx)"
              :stored-value="storedArrayItem(idx)"
              :effective-value="effectiveArrayItem(idx)"
              :path="appendPath(idx)"
              :issues="issues?.length ? issuesByChild.children.get(String(idx)) : undefined"
              :editor-features="editorFeatures"
              :preserve-raw-number="preserveRawNumber"
              :depth="depth + 1"
              :disabled="disabled"
              :read-only="readOnly"
              :before-record-mutation="beforeRecordMutation"
              :node-actions="nodeActions"
              :force-header="!isComplexNode(node.item)"
              class="min-w-0 flex-1"
              @update:model-value="onArrayItemUpdate(idx, $event)"
            />
          </div>
          <button
            type="button"
            v-if="!interactionsDisabled"
            class="mt-1 flex cursor-pointer items-center gap-1 rounded-sm border border-dashed border-border-default bg-transparent px-2 py-0.75 text-small text-text-muted hover:border-text-muted hover:text-text-primary"
            @click="addArrayItem"
          >
            <Plus :size="12" :stroke-width="2" /> 添加
          </button>
        </div>
      </TreeNodeShell>
    </template>

    <template v-else-if="node.kind === 'record'">
      <TreeNodeShell :button-id="inputId" :description-id="feedbackId" collapsible :expanded="open" :meta="headerMeta" :child-inset="false" @toggle="open = !open">
        <template #label>
          <template v-if="headerEditing">
            <input
              v-model="headerEditDraft"
              class="input-base h-7 min-w-0 flex-1 rounded-md px-2 font-mono text-small"
              :placeholder="headerEditPlaceholder ?? '输入名称'"
              :disabled="interactionsDisabled"
              autofocus
              @blur="onHeaderEditBlur"
              @keydown.enter.prevent="onHeaderEditEnter"
              @click.stop
            />
          </template>
          <span v-else :class="labelClasses" :title="description">
            {{ label }}
            <span v-if="currentPathDirty" class="editor-dirty-dot" aria-hidden="true"></span>
          </span>
        </template>
        <template #actions>
          <button
            type="button"
            v-for="action in mergedHeaderActions"
            :key="action.key"
            class="flex items-center rounded-sm bg-transparent p-1 text-text-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            :class="action.danger ? 'hover:text-danger' : ''"
            :title="action.title"
            :disabled="interactionsDisabled || action.disabled"
            @click.stop="onHeaderActionClick(action)"
          >
            <component :is="actionIcon(action.icon)" :size="12" :stroke-width="2" />
            <span v-if="action.label" class="ml-1">{{ action.label }}</span>
          </button>
        </template>

        <div class="ml-1.5 border-l border-border-default pl-4">
          <div v-for="[key] in recordEntries" :key="key" class="py-1">
            <SchemaNode
              :node="node.value"
              :field-key="isComplexNode(node.value) ? undefined : key"
              :header-label="key"
              :header-editing="editingRecordKey === key"
              :header-edit-value="key"
              :header-edit-placeholder="'输入 key'"
              :header-actions="interactionsDisabled ? [] : recordHeaderActions(key)"
              :model-value="asObj(modelValue)[key]"
              :inherited="inheritedRecordValue(key)"
              :default-value="defaultRecordValue(key)"
              :stored-value="storedRecordValue(key)"
              :effective-value="effectiveRecordValue(key)"
              :path="appendPath(key)"
              :issues="issues?.length ? issuesByChild.children.get(key) : undefined"
              :editor-features="editorFeatures"
              :preserve-raw-number="preserveRawNumber"
              :depth="depth + 1"
              :disabled="disabled"
              :read-only="readOnly"
              :before-record-mutation="beforeRecordMutation"
              :node-actions="nodeActions"
              :force-header="true"
              :on-header-edit-submit="(rawKey: string) => renameRecordKey(key, rawKey)"
              class="min-w-0 flex-1"
              @update:model-value="onRecordValueUpdate(key, $event)"
            />
          </div>
          <button
            type="button"
            v-if="!interactionsDisabled"
            class="mt-1 flex cursor-pointer items-center gap-1 rounded-sm border border-dashed border-border-default bg-transparent px-2 py-0.75 text-small text-text-muted hover:border-text-muted hover:text-text-primary"
            @click="addRecordEntry"
          >
            <Plus :size="12" :stroke-width="2" /> 添加
          </button>
        </div>
      </TreeNodeShell>
    </template>

    <template v-else-if="node.kind === 'union'">
      <div class="flex flex-col items-stretch gap-1 py-1">
        <div class="flex min-w-0 items-center justify-between gap-2">
          <input
            v-if="node.schema.discriminator && headerEditing"
            v-model="headerEditDraft"
            class="input-base h-7 min-w-0 flex-1 rounded-md px-2 font-mono text-small"
            :placeholder="headerEditPlaceholder ?? '输入名称'"
            :disabled="interactionsDisabled"
            @blur="onHeaderEditBlur"
            @keydown.enter.prevent="onHeaderEditEnter"
          />
          <label v-else :for="inputId" class="text-small leading-[1.3] text-text-muted" :title="description">{{ label }}</label>
          <div v-if="node.schema.discriminator" class="flex shrink-0 items-center gap-1">
            <button
              type="button"
              v-for="action in mergedHeaderActions"
              :key="action.key"
              class="flex items-center rounded-sm bg-transparent p-1 text-text-subtle hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
              :class="action.danger ? 'hover:text-danger' : ''"
              :title="action.title"
              :disabled="interactionsDisabled || action.disabled"
              @click.stop="onHeaderActionClick(action)"
            >
              <component :is="actionIcon(action.icon)" :size="12" :stroke-width="2" />
            <span v-if="action.label" class="ml-1">{{ action.label }}</span>
            </button>
          </div>
        </div>
        <select :id="inputId" :aria-invalid="errorId ? true : undefined" :aria-describedby="errorId" class="input-base min-h-6 max-w-60 px-1.5 py-0.5 text-small" :value="activeUnionIdx" :disabled="interactionsDisabled" @change="onUnionSelect">
          <option v-for="(opt, idx) in unionOptions" :key="idx" :value="idx">
            {{ getUnionOptionLabel(opt, idx) }}
          </option>
        </select>
      </div>
      <SchemaNode
        v-if="activeUnionNode"
        :key="node.schema.discriminator ? activeUnionIdx : undefined"
        :node="activeUnionNode"
        :model-value="modelValue"
        :inherited="inherited"
        :default-value="activeUnionDefaultValue"
        :stored-value="storedValue"
        :effective-value="effectiveValue"
        :path="path"
        :issues="unionBranchIssues"
        :editor-features="editorFeatures"
        :preserve-raw-number="preserveRawNumber"
        :depth="depth + 1"
        :disabled="disabled"
        :read-only="readOnly"
        :before-record-mutation="beforeRecordMutation"
        :node-actions="nodeActions"
        @update:model-value="onUnionValueUpdate"
      />
    </template>
    <div v-if="toggleErrorId" :id="toggleErrorId" class="text-small text-danger">
      <p v-for="(issue, index) in toggleIssues" :key="index">{{ issue.message }}</p>
    </div>
    <div v-if="variantErrorId" :id="variantErrorId" class="text-small text-danger">
      <p v-for="(issue, index) in variantIssues" :key="index">{{ issue.message }}</p>
    </div>
    <div v-if="feedbackId" :id="feedbackId" class="text-small text-danger">
      <p v-for="(issue, index) in localIssues" :key="index">{{ issue.message }}</p>
      <p v-if="collapsedErrors">{{ collapsedErrors }} 项错误</p>
    </div>
  </div>
</template>

<style scoped>
@import "../../../vue-workbench/src/layer-order.css";

@layer components {
  .editor-field-row {
    border-radius: 6px;
    padding-inline-start: 4px;
  }

  @media (hover: hover) {
    .editor-field-row:hover {
      background: var(--surface-hover);
    }
  }

  .editor-node-layered-local {
    position: relative;
  }

  .editor-node-layered-local::before {
    content: "";
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: -7px;
    width: 2px;
    border-radius: 1px;
    background: var(--accent);
    opacity: 0.72;
  }

  .editor-dirty-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    flex-shrink: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 78%, var(--text-on-accent) 22%);
  }
}
</style>
