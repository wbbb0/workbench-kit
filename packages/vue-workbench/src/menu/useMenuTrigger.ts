import { useId } from "vue";
import { useWorkbenchOwner } from "../runtime/workbenchAreaContext.js";
import type { MenuAnchor, MenuNode, MenuSource } from "./types.js";
import { useMenuRuntime } from "./useMenuRuntime.js";

const LONG_PRESS_MS = 420;

export function useMenuTrigger<Context extends unknown[]>(options: {
  baseId?: string;
  source: MenuSource;
  resolveItems: (...context: Context) => MenuNode[];
}) {
  const { openMenu, closeMenu, openMenus } = useMenuRuntime();
  const id = options.baseId ?? useId();
  const active = useWorkbenchOwner(() => {
    clearLongPress();
    if (openMenus.value.some(menu => menu.id === id)) closeMenu(id);
  });
  let longPressTimer: ReturnType<typeof setTimeout> | null = null;

  function clearLongPress() {
    if (longPressTimer !== null) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }
  function openFromAnchor(anchor: MenuAnchor, context: Context) {
    if (active())
      openMenu({
        id,
        source: options.source,
        anchor,
        items: options.resolveItems(...context),
      });
  }
  function onClick(event: MouseEvent, ...context: Context) {
    openFromAnchor({ element: event.currentTarget as HTMLElement }, context);
  }
  function onContextMenu(event: MouseEvent, ...context: Context) {
    event.preventDefault();
    clearLongPress();
    openFromAnchor({ x: event.clientX, y: event.clientY }, context);
  }
  function onKeydown(event: KeyboardEvent, ...context: Context) {
    if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey))
      return;
    event.preventDefault();
    clearLongPress();
    openFromAnchor({ element: event.currentTarget as HTMLElement }, context);
  }
  function onPointerDown(event: PointerEvent, ...context: Context) {
    if (event.pointerType === "mouse" || !active()) return;
    clearLongPress();
    const anchor = { x: event.clientX, y: event.clientY };
    longPressTimer = setTimeout(() => {
      longPressTimer = null;
      openFromAnchor(anchor, context);
    }, LONG_PRESS_MS);
  }
  return {
    onClick,
    onContextMenu,
    onKeydown,
    onPointerDown,
    onPointerUp: clearLongPress,
    onPointerCancel: clearLongPress,
  };
}
