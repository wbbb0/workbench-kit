import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref, shallowRef } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkbenchRuntimeRoot from "../WorkbenchRuntimeRoot.vue";
import { defineWorkbenchView } from "../types.js";
import { useWorkbenchWindows, type WorkbenchWindowManager } from "../windows/useWorkbenchWindows.js";
import WorkbenchOptionPicker from "./WorkbenchOptionPicker.vue";
import WorkbenchPopover from "./WorkbenchPopover.vue";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("WorkbenchPopover", () => {
  it("在窗口右下边缘打开时翻到锚点上方并限制宽度", () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
      return this === anchor
        ? new DOMRect(window.innerWidth - 80, window.innerHeight - 56, 56, 36)
        : new DOMRect(0, 0, 320, 208);
    });
    const wrapper = mount(WorkbenchPopover, { props: { anchor, label: "选择" } });

    const surface = document.querySelector<HTMLElement>("[role='dialog']")!;
    expect(surface.style.left).toBe(`${window.innerWidth - 328}px`);
    expect(surface.style.top).toBe(`${window.innerHeight - 268}px`);
    expect(surface.style.maxWidth).toBe(`${window.innerWidth - 16}px`);
    expect(surface.style.maxHeight).toBe(`${window.innerHeight - 16}px`);
    wrapper.unmount();
  });

  it("聚焦首项和切换后的搜索框，Escape 关闭后恢复锚点焦点", async () => {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const picking = ref(false);
    const open = ref(true);
    const wrapper = mount({ setup: () => () => open.value && h(WorkbenchPopover, {
      anchor,
      label: "选择",
      onClose: () => { open.value = false; },
    }, () => h(WorkbenchOptionPicker, {
      key: String(picking.value),
      options: [{ value: "1", label: "第一项" }],
      searchable: picking.value,
      autofocus: picking.value,
    })) });
    expect(document.activeElement?.getAttribute("role")).toBe("option");
    picking.value = true;
    await nextTick();
    const input = document.querySelector("input");
    expect(document.activeElement).toBe(input);
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    await nextTick();
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(document.activeElement).toBe(anchor);
    wrapper.unmount();
  });

  it("外部点击关闭时保留外部焦点，并清理已卸载浮层的监听", async () => {
    const anchor = document.createElement("button");
    const outside = document.createElement("button");
    document.body.append(anchor, outside);
    const removeListener = vi.spyOn(document, "removeEventListener");
    const wrapper = mount(WorkbenchPopover, { props: { anchor, label: "选择" } });
    anchor.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(wrapper.emitted("close")).toBeUndefined();

    outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    outside.focus();
    expect(wrapper.emitted("close")).toHaveLength(1);
    wrapper.unmount();
    await nextTick();
    expect(document.activeElement).toBe(outside);
    expect(removeListener).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(removeListener).toHaveBeenCalledWith("focusin", expect.any(Function), true);
    expect(removeListener).toHaveBeenCalledWith("keydown", expect.any(Function));
  });

  it("模态窗口允许浮层搜索聚焦，逐层处理 Escape，并保持窗口的焦点约束", async () => {
    let windows!: WorkbenchWindowManager;
    const Owner = defineComponent({ setup() {
      windows = useWorkbenchWindows();
      return () => h("button", { id: "outside" }, "外部按钮");
    } });
    const Content = defineComponent({ setup() {
      const anchor = shallowRef<HTMLElement>();
      const picking = ref(false);
      return () => h("div", [
        h("button", { id: "anchor", onClick: (event: MouseEvent) => {
          anchor.value = event.currentTarget as HTMLElement;
        } }, "添加筛选"),
        anchor.value && h(WorkbenchPopover, {
          anchor: anchor.value,
          label: "选择",
          onClose: () => { anchor.value = undefined; },
        }, () => h(WorkbenchOptionPicker, {
          key: String(picking.value),
          options: [{ value: "1", label: "第一项" }],
          searchable: picking.value,
          autofocus: true,
          onSelect: () => { picking.value = true; },
        })),
      ]);
    } });
    const wrapper = mount(WorkbenchRuntimeRoot, {
      attachTo: document.body,
      props: { view: defineWorkbenchView({ id: "test", title: "测试", areas: { mainArea: Owner } }) },
      slots: { default: () => h(Owner) },
    });
    function escape(target: Element, isComposing = false) {
      target.dispatchEvent(new KeyboardEvent("keydown", {
        key: "Escape", bubbles: true, cancelable: true, isComposing,
      }));
    }

    try {
      windows.openDialogSync({
        title: "模态窗口",
        size: "md",
        modal: true,
        trapFocus: true,
        closeOnEscape: true,
        blocks: [{ kind: "component", component: Content }],
      });
      await nextTick();
      const modal = wrapper.get<HTMLElement>("[aria-modal='true']").element;
      const anchor = wrapper.get<HTMLButtonElement>("#anchor");
      await anchor.trigger("click");
      const option = document.querySelector<HTMLButtonElement>("[role='option']")!;
      expect(document.activeElement).toBe(option);
      option.click();
      await nextTick();
      const search = document.querySelector<HTMLInputElement>("[aria-label='选择'] input")!;
      expect(document.activeElement).toBe(search);
      escape(search, true);
      await nextTick();
      expect(document.activeElement).toBe(search);
      escape(search);
      await nextTick();
      await nextTick();
      expect(document.querySelector("[aria-label='选择']")).toBeNull();
      expect(windows.snapshot()).toHaveLength(1);
      expect(document.activeElement).toBe(anchor.element);

      wrapper.get<HTMLButtonElement>("#outside").element.focus();
      expect(document.activeElement).toBe(modal);
      escape(modal);
      await nextTick();
      expect(windows.snapshot()).toHaveLength(0);
    } finally {
      wrapper.unmount();
    }
  });
});
