<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { FileText, Image as ImageIcon, File, Folder, FolderOpen, ChevronDown, ChevronRight } from "@lucide/vue";
import { TreeNodeShell } from "@workbench-kit/vue-workbench";
import type { LocalFileItem } from "./types";
import type { FileLocation } from "./operations.js";
import type { FileWorkspaceDrag } from "./composables/useFileWorkspaceDrag.js";
import FileWorkspaceDropHint from "./FileWorkspaceDropHint.vue";

defineOptions({ name: "WorkspaceFileTree" });
defineSlots<{ actions?: (props: { item: LocalFileItem }) => unknown; directoryEnd?: (props: { item: LocalFileItem }) => unknown; meta?: (props: { item: LocalFileItem }) => unknown }>();

const props = withDefaults(defineProps<{
  /** 当前层要渲染的文件/目录列表。 */
  items: LocalFileItem[];
  /** 已展开目录 path 列表。 */
  expandedPaths: string[];
  /** 目录 path 到其子项列表的缓存。 */
  itemsByPath: Record<string, LocalFileItem[]>;
  /** 当前选中的文件或目录 path。 */
  selectedPath: string | null;
  /** 选择模式。multiple 模式使用 checkbox，并由调用方维护级联选择状态。 */
  selectionMode?: "single" | "multiple";
  /** multiple 模式中完全选中的 path。 */
  selectedPaths?: string[];
  /** multiple 模式中部分选中的目录 path。 */
  indeterminatePaths?: string[];
  /** 当前递归深度。根层默认为 0。 */
  depth?: number;
  /** 默认关闭；拖放内容由调用方设置/读取。 */
  draggable?: boolean;
  dropEnabled?: boolean;
  workspaceDrag?: FileWorkspaceDrag;
  /** 当前层的父目录，子层递归沿用 rootId 并更新 path。 */
  dropLocation?: FileLocation;
  touchDensity?: boolean;
  /** 可选紧凑行高；触摸密度开启时仍保留较大点击区域。 */
  compact?: boolean;
  showActions?: boolean;
  /** 保留默认点击目录展开；开启后目录label导航、独立按钮展开。 */
  directoryNavigation?: boolean;
  /** 显式开启右键菜单入口，默认不拦截浏览器contextmenu。 */
  contextActions?: boolean;
}>(), {
  depth: 0,
  selectionMode: "single",
  selectedPaths: () => [],
  indeterminatePaths: () => []
});

const emit = defineEmits<{
  toggleDirectory: [path: string];
  selectItem: [item: LocalFileItem];
  toggleSelection: [item: LocalFileItem, selected: boolean];
  dragItem: [item: LocalFileItem, event: DragEvent];
  dropItem: [item: LocalFileItem, event: DragEvent];
  itemAction: [item: LocalFileItem, event: MouseEvent];
}>();

const expandedSet = computed(() => new Set(props.expandedPaths));
const selectedSet = computed(() => new Set(props.selectedPaths));
const indeterminateSet = computed(() => new Set(props.indeterminatePaths));
const dropArea = ref<HTMLElement | null>(null);
const dropItems = computed(() => new Map(props.items.map(item => [item.path, item])));

function itemDropLocation(item: LocalFileItem): FileLocation | null {
  if (!props.dropLocation) return null;
  if (item.kind === "directory") return { rootId: props.dropLocation.rootId, path: item.path };
  return props.depth > 0 ? props.dropLocation : null;
}

function resolveDrop(element: Element) {
  if (!props.dropLocation) return null;
  if (element === dropArea.value && props.depth > 0) return { target: props.dropLocation };
  const row = element.closest(".tree-shell-header")?.parentElement;
  if (row?.parentElement !== dropArea.value) return null;
  const path = row?.dataset.fileTreeDropPath;
  const item = path === undefined ? undefined : dropItems.value.get(path);
  const target = item ? itemDropLocation(item) : null;
  if (!item || !target) return null;
  return {
    target,
    expand: item.kind === "directory" && !expandedSet.value.has(item.path)
      ? () => { if (!expandedSet.value.has(item.path)) emit("toggleDirectory", item.path); }
      : undefined
  };
}

watchEffect(onCleanup => {
  if (props.workspaceDrag && dropArea.value) onCleanup(props.workspaceDrag.register(dropArea.value, resolveDrop));
});

function itemIcon(item: LocalFileItem) {
  if (/\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(item.name)) {
    return ImageIcon;
  }
  if (/\.(txt|md|json|ya?ml|log|ts|tsx|js|jsx|vue|css|html)$/i.test(item.name)) {
    return FileText;
  }
  return File;
}

function context(item: LocalFileItem, event: MouseEvent) {
  if (!props.contextActions) return;
  event.preventDefault(); event.stopPropagation(); emit("itemAction",item,event);
}

function forwardToggleSelection(item: LocalFileItem, selected: boolean) {
  emit("toggleSelection", item, selected);
}
</script>

<template>
  <div ref="dropArea" class="flex w-max min-w-full flex-col gap-0.5" :class="{
    'file-tree-workspace-drop':workspaceDrag,
    'file-tree-level-blocked':workspaceDrag?.effectFor(depth > 0 ? dropLocation ?? null : null) === 'none'
  }">
    <template v-for="item in items" :key="item.path">
      <TreeNodeShell
        :draggable="draggable"
        :data-file-tree-drop-path="workspaceDrag ? item.path : undefined"
        :class="{
          'file-tree-touch':touchDensity,
          'file-tree-drop-blocked':workspaceDrag?.effectFor(itemDropLocation(item)) === 'none',
          'file-tree-drop-target':item.kind === 'directory' && workspaceDrag?.isTarget(itemDropLocation(item))
        }"
        @contextmenu="context(item,$event)"
        @dragstart.stop="emit('dragItem', item, $event)"
        @dragover="!workspaceDrag && dropEnabled && item.kind === 'directory' && $event.preventDefault()"
        @drop="!workspaceDrag && dropEnabled && item.kind === 'directory' && ($event.preventDefault(), $event.stopPropagation(), emit('dropItem',item,$event))"
        :collapsible="item.kind === 'directory' && !directoryNavigation"
        :expanded="expandedSet.has(item.path)"
        :selected="selectionMode === 'single' && selectedPath === item.path"
        :child-inset="false"
        :indent-px="props.depth * 22"
        icon-mode="files"
        @toggle="emit('toggleDirectory', item.path)"
        @select="emit('selectItem', item)"
      >
        <template v-if="selectionMode === 'multiple' || (directoryNavigation && item.kind === 'directory')" #leading>
          <button v-if="directoryNavigation && item.kind === 'directory'" type="button" class="flex shrink-0 items-center justify-center" :class="compact && !touchDensity ? 'size-6' : 'size-9'" :aria-label="`${expandedSet.has(item.path) ? '折叠' : '展开'} ${item.name}`" :aria-expanded="expandedSet.has(item.path)" @click.stop="emit('toggleDirectory',item.path)"><component :is="expandedSet.has(item.path) ? ChevronDown : ChevronRight" :size="14" /></button>
          <input v-if="selectionMode === 'multiple'"
            type="checkbox"
            class="size-4 shrink-0"
            :aria-label="`Select ${item.name}`"
            :checked="selectedSet.has(item.path)"
            :indeterminate="indeterminateSet.has(item.path)"
            @pointerdown.stop
            @click.stop
            @change="emit('toggleSelection', item, ($event.target as HTMLInputElement).checked)"
          />
        </template>
        <template #icon>
          <component
            v-if="item.kind !== 'directory' || directoryNavigation"
            :is="item.kind === 'directory' ? (expandedSet.has(item.path) ? FolderOpen : Folder) : itemIcon(item)"
            :size="13"
            :stroke-width="1.8"
            class="shrink-0 text-text-muted"
          />
        </template>
        <template #label>
          <span class="tree-label">{{ item.name }}</span>
        </template>
        <template v-if="showActions || $slots.actions" #actions>
          <slot name="actions" :item="item"><button type="button" class="flex shrink-0 items-center justify-center rounded hover:bg-surface-hover" :class="compact && !touchDensity ? 'size-6' : 'size-9'" :aria-label="`${item.name} 的更多操作`" @click.stop="emit('itemAction',item,$event)">⋯</button></slot>
        </template>
        <template #meta>
          <slot name="meta" :item="item"><span class="tree-meta">{{ item.kind === "directory" ? "目录" : "文件" }}</span></slot>
        </template>

        <template v-if="item.kind === 'directory' && expandedSet.has(item.path)">
          <div>
            <WorkspaceFileTree
              :items="itemsByPath[item.path] ?? []"
              :expanded-paths="expandedPaths"
              :items-by-path="itemsByPath"
              :selected-path="selectedPath"
              :selection-mode="selectionMode"
              :selected-paths="selectedPaths"
              :indeterminate-paths="indeterminatePaths"
              :depth="props.depth + 1"
              :workspace-drag="workspaceDrag"
              :drop-location="dropLocation && {rootId:dropLocation.rootId,path:item.path}"
              :draggable="draggable" :drop-enabled="dropEnabled" :touch-density="touchDensity" :compact="compact" :show-actions="showActions" :directory-navigation="directoryNavigation" :context-actions="contextActions"
              @drag-item="(item,event) => emit('dragItem',item,event)"
              @drop-item="(item,event) => emit('dropItem',item,event)"
              @item-action="(item,event) => emit('itemAction',item,event)"
              @toggle-directory="emit('toggleDirectory', $event)"
              @select-item="emit('selectItem', $event)"
              @toggle-selection="forwardToggleSelection"
            >
              <template v-if="$slots.actions" #actions="{ item }: { item: LocalFileItem }"><slot name="actions" :item="item" /></template>
              <template v-if="$slots.meta" #meta="{ item }: { item: LocalFileItem }"><slot name="meta" :item="item" /></template>
              <template v-if="$slots.directoryEnd" #directoryEnd="{ item }: { item: LocalFileItem }"><slot name="directoryEnd" :item="item" /></template>
            </WorkspaceFileTree>
            <slot name="directoryEnd" :item="item" />
          </div>
        </template>
      </TreeNodeShell>
    </template>
    <FileWorkspaceDropHint v-if="workspaceDrag" :drag="workspaceDrag" :owner="dropArea" />
  </div>
</template>

<style scoped>
.file-tree-touch :deep(.tree-shell-header > button) { min-height:44px; }
.file-tree-workspace-drop { row-gap: 10px; }
.file-tree-level-blocked { cursor: not-allowed; }
.file-tree-workspace-drop :deep(.tree-shell-header) { cursor: default; }
.file-tree-drop-blocked > :deep(.tree-shell-header) { opacity:.42; cursor:not-allowed; }
.file-tree-drop-blocked > :deep(.tree-shell-header button) { cursor:not-allowed; }
.file-tree-drop-target > :deep(.tree-shell-header) {
  outline: 2px solid var(--accent, #6789c6);
  outline-offset: -2px;
  background: var(--surface-selected, rgba(80,130,220,.18));
}
</style>
