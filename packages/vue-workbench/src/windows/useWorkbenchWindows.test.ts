import { configureWorkbenchViewportDetector } from "../runtime/workbenchViewport";
import { useChildDialog, useScopedFloatingWindows } from "./useScopedFloatingWindows";
import { useScopedDialog } from "./useScopedDialog";
import { defineComponent, h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { defineWorkbenchView } from "../types";
import WorkbenchRuntimeRoot from "../WorkbenchRuntimeRoot.vue";
import { useWorkbenchWindows, type WorkbenchWindowManager } from "./useWorkbenchWindows";

it("并存的 runtime 各自显示和关闭自己的窗口", async () => {
  const services: WorkbenchWindowManager[] = [];
  const Consumer = defineComponent({ setup() {
    services.push(useWorkbenchWindows());
    return () => h("span");
  } });
  function mountRoot(id: string) {
    return mount(WorkbenchRuntimeRoot, {
      props: { view: defineWorkbenchView({ id, title: id, areas: { mainArea: Consumer } }) },
      slots: { default: () => h(Consumer) },
    });
  }
  const first = mountRoot("first"), second = mountRoot("second");
  try {
    services[0]!.openDialogSync({ id: "a", title: "第一个窗口", size: "md" });
    services[1]!.openDialogSync({ id: "b", title: "第二个窗口", size: "md" });
    await nextTick();
    expect(first.get('[role="dialog"]').attributes("aria-label")).toBe("第一个窗口");
    expect(second.get('[role="dialog"]').attributes("aria-label")).toBe("第二个窗口");
    await first.get('[aria-label="关闭"]').trigger("click");
    expect(first.find('[role="dialog"]').exists()).toBe(false);
    expect(second.find('[role="dialog"]').exists()).toBe(true);
  } finally { second.unmount(); first.unmount(); }
});

it("作用域窗口替换、关闭恢复焦点，组件卸载清理当前窗口", async () => {
  let dialog!: ReturnType<typeof useScopedDialog>;
  const Owner = defineComponent({
    setup() {
      dialog = useScopedDialog({ showCloseButton: true });
      return () => h("button", { id: "opener" }, "open");
    },
  });
  const root = mount(WorkbenchRuntimeRoot, {
    attachTo: document.body,
    props: { view: defineWorkbenchView({ id: "scope", title: "Scope", areas: { mainArea: Owner } }) },
    slots: { default: () => h(Owner) },
  });
  try {
    const opener = root.get<HTMLButtonElement>("#opener").element;
    opener.focus();
    const old = dialog.open({ title: "first", size: "md" });
    const next = dialog.open({ title: "second", size: "md" });
    expect(await old).toBeUndefined();
    await nextTick();
    expect(root.findAll('[role="dialog"]')).toHaveLength(1);
    await root.get('[aria-label="关闭"]').trigger("click");
    expect((await next)?.reason).toBe("close");
    expect(document.activeElement).toBe(opener);
    const pending = dialog.open({ title: "closing", size: "md" });
    root.unmount();
    expect(await pending).toBeUndefined();
  } finally {
    if (root.exists()) root.unmount();
  }
});

it("具名浮窗聚焦已有实例，旧实例的关闭结果不会解除新实例的页面归属", async () => {
  let floating!: ReturnType<typeof useScopedFloatingWindows>;
  let windows!: WorkbenchWindowManager;
  const Owner = defineComponent({ setup() {
    floating = useScopedFloatingWindows();
    windows = useWorkbenchWindows();
    return () => h("span");
  } });
  const root = mount(WorkbenchRuntimeRoot, {
    props: { view: defineWorkbenchView({ id: "floats", title: "floats", areas: { mainArea: Owner } }) },
    slots: { default: () => h(Owner) },
  });
  const definition = { title: "窗口", size: "sm" } as const;
  try {
    const anonymous = floating.open(definition);
    const first = floating.open(definition, { key: "1", cascade: true });
    const [unnamed, named] = windows.snapshot();
    expect(unnamed!.id).not.toEqual(named!.id);
    expect(named!.position).toEqual({ x: 28, y: 28 });
    expect(named!.definition.modal).toBe(false);
    await floating.open(definition, { key: "1" });
    expect(windows.snapshot()).toHaveLength(2);
    windows.close(named!.id, { reason: "close", values: {} });
    const second = floating.open(definition, { key: "1" });
    expect((await first)?.reason).toBe("close");
    expect(floating.focus("1")).toBe(true);
    floating.closeAll();
    expect((await second)?.reason).toBe("dismiss");
    expect((await anonymous)?.reason).toBe("dismiss");
    expect(windows.snapshot()).toHaveLength(0);

    const pending = floating.open(definition, { key: "later" });
    root.unmount();
    expect((await pending)?.reason).toBe("dismiss");
    expect(await floating.open(definition)).toBeUndefined();
    expect(windows.snapshot()).toHaveLength(0);
  } finally {
    if (root.exists()) root.unmount();
  }
});

it.each([true, false])("关闭子窗恢复重挂触发按钮并保留桌面已选择的控件，父窗关闭时子窗随之关闭（移动端 %s）", async (mobile) => {
  configureWorkbenchViewportDetector({ isMobile: () => mobile, subscribe: () => () => {} });
  let child!: ReturnType<typeof useChildDialog>;
  let windows!: WorkbenchWindowManager;
  const Owner = defineComponent({ setup() {
    child = useChildDialog();
    windows = useWorkbenchWindows();
    return () => h("span");
  } });
  const Trigger = defineComponent({ setup: () => () => h("div", [h("button", { id: "child-opener" }, "展开"), h("button", { id: "other" }, "其他")]) });
  const root = mount(WorkbenchRuntimeRoot, {
    attachTo: document.body,
    props: { view: defineWorkbenchView({ id: "child", title: "child", areas: { mainArea: Owner } }) },
    slots: { default: () => h(Owner) },
  });
  try {
    windows.openDialogSync({ id: "parent", title: "父窗", size: "sm", blocks: [{ kind: "component", component: Trigger }] });
    await nextTick();
    const opener = root.get<HTMLButtonElement>("#child-opener").element;
    const definition = { id: "child", parentId: "parent", title: "子窗", size: "sm" } as const;
    const first = child(definition, opener);
    await nextTick();
    expect(opener.isConnected).toBe(!mobile);
    windows.close("child", { reason: "close", values: {} });
    if (!mobile) root.get<HTMLButtonElement>("#other").element.focus();
    expect((await first)?.reason).toBe("close");
    const remounted = root.get<HTMLButtonElement>("#child-opener").element;
    expect(document.activeElement).toBe(mobile ? remounted : root.get("#other").element);

    const second = child(definition, remounted);
    windows.close("parent", { reason: "dismiss", values: {} });
    expect((await second)?.reason).toBe("dismiss");
    expect(windows.snapshot()).toHaveLength(0);
    expect(await child(definition, remounted)).toBeUndefined();
  } finally {
    root.unmount();
    configureWorkbenchViewportDetector();
  }
});
