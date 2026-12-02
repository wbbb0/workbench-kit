import { nextTick, useId } from "vue";
import { useWorkbenchOwner } from "../runtime/workbenchAreaContext.js";
import type { WorkbenchDialogDefinition } from "./types.js";
import { useWorkbenchWindows } from "./useWorkbenchWindows.js";

/** 每个所有者可并排打开多个浮窗。业务 key 用于查找窗口，每次重开分配新的实例 ID。 */
export function useScopedFloatingWindows(
  defaults: Partial<WorkbenchDialogDefinition> = {},
) {
  const windows = useWorkbenchWindows();
  const owner = useId();
  const entries = new Map<string | symbol, string>();
  const active = useWorkbenchOwner(closeAll);
  let sequence = 0;

  function closeAll() {
    const ids = [...entries.values()];
    entries.clear();
    for (const id of ids) {
      if (windows.get(id)) windows.close(id, { reason: "dismiss", values: {} });
    }
  }
  function focus(key: string) {
    const id = entries.get(key);
    if (!active() || id === undefined || !windows.get(id)) return false;
    windows.focus(id);
    return true;
  }
  async function open(
    definition: WorkbenchDialogDefinition,
    options: { key?: string; cascade?: boolean } = {},
  ) {
    if (!active() || (options.key !== undefined && focus(options.key))) return;
    const key = options.key ?? Symbol();
    const id = `${owner}-float-${++sequence}`;
    const count = options.cascade
      ? [...entries.values()].filter((current) => windows.get(current)).length
      : 0;
    entries.set(key, id);
    try {
      const result = windows.openDialog({
        modal: false,
        trapFocus: false,
        closeOnBackdrop: false,
        ...defaults,
        ...definition,
        id,
      });
      if (count) {
        const offset = (count % 6) * 28;
        windows.move(id, { x: offset, y: offset });
      }
      return await result;
    } finally {
      if (entries.get(key) === id) entries.delete(key);
    }
  }
  return {
    open,
    focus,
    closeAll,
    has(key: string) {
      const id = entries.get(key);
      return id !== undefined && !!windows.get(id);
    },
  };
}

/** 父窗口负责子窗口生命周期。移动端父页重新挂载后通过触发元素的稳定 ID 恢复焦点。 */
export function useChildDialog(
  defaults: Partial<WorkbenchDialogDefinition> = {},
) {
  const windows = useWorkbenchWindows();
  return async (
    definition: WorkbenchDialogDefinition & { parentId: string },
    opener: HTMLElement,
  ) => {
    if (!windows.get(definition.parentId)) return;
    const result = await windows.openDialog({
      ...defaults,
      ...definition,
      kind: "child-dialog",
    });
    await nextTick();
    if (windows.desktopWindows.value.at(-1)?.id === definition.parentId) {
      const target = opener.isConnected
        ? opener
        : opener.ownerDocument.getElementById(opener.id);
      const doc = opener.ownerDocument;
      const focused = doc.activeElement;
      // 关闭子窗时，焦点通常先回到父窗容器。保留用户已选择的具体控件。
      if (target && (!focused || focused === doc.body || focused === target.closest('[role="dialog"]'))) {
        target.focus({ preventScroll: true });
      }
    }
    return result;
  };
}
