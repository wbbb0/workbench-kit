import { mount } from "@vue/test-utils";
import { computed, defineComponent, h, ref } from "vue";
import { expect, it, vi } from "vitest";
import { provideWorkbenchAreaPresentation } from "../runtime/workbenchAreaContext";
import {
  createWorkbenchController,
  provideWorkbenchController,
} from "../runtime/workbenchController";
import { defineWorkbenchView } from "../types";
import { useMenuTrigger } from "./useMenuTrigger";

it("列表右键和键盘使用各自的锚点，区域停用时清理菜单和待触发的长按", async () => {
  vi.useFakeTimers();
  const active = ref(true);
  const controller = createWorkbenchController(
    computed(() =>
      defineWorkbenchView({ id: "menu", title: "菜单", areas: { mainArea: defineComponent({ render: () => h("span") }) } }),
    ),
  );
  const menu = controller.menu;
  const Row = defineComponent({
    setup() {
      const trigger = useMenuTrigger({
        source: "contextmenu",
        resolveItems: (key: string) => [
          { kind: "action", id: key, label: key, onSelect() {} },
        ],
      });
      return () =>
        h("button", {
          onContextmenu: (e: MouseEvent) => trigger.onContextMenu(e, "row"),
          onKeydown: (e: KeyboardEvent) => trigger.onKeydown(e, "row"),
          onPointerdown: (e: PointerEvent) => trigger.onPointerDown(e, "row"),
        });
    },
  });
  const root = mount(
    defineComponent({
      setup() {
        provideWorkbenchController(controller);
        provideWorkbenchAreaPresentation({ active, leavingPath: ref() });
        return () => h(Row);
      },
    }),
  );
  try {
    const button = root.get("button");
    await button.trigger("keydown", { key: "F10" });
    expect(menu.openMenus.value).toHaveLength(0);
    for (const key of ["ContextMenu", "F10"]) {
      await button.trigger("keydown", { key, shiftKey: key === "F10" });
      expect(menu.openMenus.value[0]?.anchor).toEqual({
        element: button.element,
      });
      expect(menu.openMenus.value[0]?.items[0]?.id).toBe("row");
      menu.closeAllMenus();
    }
    await button.trigger("contextmenu", { clientX: 12, clientY: 43 });
    expect(menu.openMenus.value[0]?.anchor).toEqual({ x: 12, y: 43 });
    await button.trigger("pointerdown", {
      pointerType: "touch",
      clientX: 1,
      clientY: 2,
    });
    active.value = false;
    vi.advanceTimersByTime(500);
    expect(menu.openMenus.value).toHaveLength(0);
    active.value = true;
    const other = { id: "other", anchor: { x: 0, y: 0 }, source: "contextmenu" as const, items: [] };
    const sub = { ...other, id: "other-child", parentId: other.id };
    menu.openMenu(other);
    menu.scheduleSubmenu(sub);
    active.value = false;
    vi.advanceTimersByTime(500);
    expect(menu.openMenus.value.map(entry => entry.id)).toEqual([other.id, sub.id]);
    menu.closeMenu(sub.id);
    menu.scheduleSubmenu(sub);
    menu.closeMenu(sub.id);
    vi.advanceTimersByTime(500);
    expect(menu.openMenus.value.map(entry => entry.id)).toEqual([other.id]);
    active.value = true;
    await button.trigger("pointerdown", {
      pointerType: "touch",
      clientX: 1,
      clientY: 2,
    });
    vi.advanceTimersByTime(500);
    expect(menu.openMenus.value[0]?.anchor).toEqual({ x: 1, y: 2 });
    root.unmount();
    expect(menu.openMenus.value).toHaveLength(0);
  } finally {
    if (root.exists()) root.unmount();
    vi.useRealTimers();
  }
});
