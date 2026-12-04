import { inject, nextTick, onBeforeUnmount, onMounted, provide, watch, type InjectionKey } from "vue";
import type { PathSegment } from "../editorState";

export interface TreeIssue {
  path: readonly PathSegment[];
  message: string;
}

type FocusPath = readonly PathSegment[] | undefined;
type ResolveTreeFocus = (target: readonly PathSegment[], signal: AbortSignal) => Promise<HTMLElement | undefined>;
// Union 的选中分支与 union 本身共用路径。
type FocusChildKey = string | null;
const treeFocusKey: InjectionKey<{
  pathLength: () => number;
  register: (key: FocusChildKey, resolve: ResolveTreeFocus) => () => void;
}> = Symbol("treeFocus");

export function isTreePathPrefix(prefix: readonly PathSegment[], path: readonly PathSegment[]) {
  return prefix.length <= path.length && prefix.every((part, i) => String(part) === String(path[i]));
}

export function useTreeFocusRequest(
  source: () => FocusPath,
  path: () => readonly PathSegment[],
  element: () => HTMLElement | null,
  resolve: ResolveTreeFocus,
) {
  const parent = inject(treeFocusKey, null);
  let children: Map<FocusChildKey, ResolveTreeFocus> | undefined;
  provide(treeFocusKey, {
    pathLength: () => path().length,
    register(key, child) {
      (children ??= new Map()).set(key, child);
      return () => {
        if (children?.get(key) === child) children.delete(key);
      };
    },
  });

  if (parent) {
    let unregister: (() => void) | undefined;
    onMounted(() => {
      // 普通子节点按字段、字典键或数组下标挂载，复用时末段不变。
      const segment = path()[parent.pathLength()];
      unregister = parent.register(segment === undefined ? null : String(segment), resolve);
    });
    onBeforeUnmount(() => unregister?.());
  } else {
    onMounted(() => {
      watch(source, async (target, _, onCleanup) => {
        const root = element();
        if (!target || !root || !isTreePathPrefix(path(), target)) return;
        const request = [...target];
        const controller = new AbortController();
        const cancel = () => controller.abort();
        const document = root.ownerDocument;
        document.addEventListener("focusin", cancel, { capture: true, signal: controller.signal });
        document.addEventListener("focusout", cancel, { capture: true, signal: controller.signal });
        onCleanup(cancel);
        try {
          await nextTick();
          const control = await resolve(request, controller.signal);
          if (!controller.signal.aborted && control?.isConnected && isTreePathPrefix(path(), request)) {
            cancel();
            control.focus();
          }
        } finally {
          cancel();
        }
      }, { immediate: true, deep: true, flush: "post" });
    });
  }

  return (key: FocusChildKey, target: readonly PathSegment[], signal: AbortSignal) =>
    children?.get(key)?.(target, signal);
}

export function partitionTreeIssues(path: readonly PathSegment[], issues: readonly TreeIssue[]) {
  const children = new Map<string, TreeIssue[]>();
  const local: TreeIssue[] = [];
  let descendants = 0;
  for (const issue of issues) {
    if (!isTreePathPrefix(path, issue.path)) continue;
    const key = issue.path[path.length];
    if (key === undefined) {
      local.push(issue);
      continue;
    }
    const child = String(key);
    const list = children.get(child) ?? [];
    list.push(issue);
    children.set(child, list);
    descendants++;
  }
  return { children, local, descendants };
}
