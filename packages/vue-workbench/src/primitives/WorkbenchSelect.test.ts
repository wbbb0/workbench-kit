import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { h, nextTick, ref } from "vue";
import { chooseSelect, openSelect } from "../../../../tests/selectInteractions";
import WorkbenchSelect from "./WorkbenchSelect.vue";
import WorkbenchMultiSelect from "./WorkbenchMultiSelect.vue";
import type { WorkbenchSelectOptionLoader } from "./selectTypes";

enableAutoUnmount(afterEach);

describe("WorkbenchSelect", () => {
  it("保持原生表单校验、外部 form 关联、change 和 reset", async () => {
    const selected = ref("");
    const onChange = vi.fn((event: Event) => (event.target as HTMLButtonElement).value);
    const wrapper = mount({
      setup: () => () => [
        h("form", { id: "choice-form" }),
        h("label", { for: "choice" }, "方案"),
        h(WorkbenchSelect<false>, {
          id: "choice",
          modelValue: selected.value,
          options: ["first", { value: "second", label: "第二项" }, { value: "old", label: "旧值", disabled: true }],
          name: "choice",
          form: "choice-form",
          placeholder: "请选择",
          required: true,
          "aria-describedby": "choice-hint",
          size: "sm",
          onChange,
          "onUpdate:modelValue": value => { selected.value = value; },
        }),
      ],
    }, { attachTo: document.body });
    const form = wrapper.get<HTMLFormElement>("form").element;
    const trigger = wrapper.get<HTMLButtonElement>("#choice");
    expect(trigger.element.labels?.[0]?.textContent).toBe("方案");
    expect(trigger.attributes("aria-describedby")).toBe("choice-hint");
    expect(form.checkValidity()).toBe(false);
    expect(document.activeElement).toBe(trigger.element);

    await chooseSelect(trigger, "second");
    expect(form.checkValidity()).toBe(true);
    expect(trigger.text()).toBe("第二项");
    expect(new FormData(form).get("choice")).toBe("second");
    expect(onChange).toHaveLastReturnedWith("second");

    selected.value = "old";
    await nextTick();
    expect(form.checkValidity()).toBe(true);
    expect(trigger.text()).toBe("旧值");
    expect(new FormData(form).has("choice")).toBe(false);

    form.reset();
    await flushPromises();
    expect(form.checkValidity()).toBe(false);
    expect(new FormData(form).has("choice")).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("在分组选择中使用键盘，关闭后恢复焦点，并派发独立快捷操作", async () => {
    const wrapper = mount(WorkbenchSelect<false>, {
      attachTo: document.body,
      props: {
        modelValue: "one",
        label: "账号",
        options: [
          { value: "one", label: "选项一", group: "同组" },
          { value: "skip", label: "禁用项", group: "同组", disabled: true },
          { value: "two", label: "选项二", group: "另一组", description: "详情" },
        ],
        actions: [{ id: "create", label: "创建" }],
        clearable: true,
      },
    });
    const trigger = wrapper.get<HTMLButtonElement>("[data-workbench-select]");
    trigger.element.focus();
    await trigger.trigger("keydown", { key: "ArrowDown" });
    const popup = await openSelect(trigger);
    const active = document.activeElement as HTMLButtonElement;
    expect(active.dataset.optionValue).toBe("one");
    active.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    await nextTick();
    const next = document.activeElement as HTMLButtonElement;
    expect(next.dataset.optionValue).toBe("two");
    expect(next.textContent).toContain("详情");
    next.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await flushPromises();
    expect(document.activeElement).toBe(trigger.element);
    expect(popup.isConnected).toBe(false);

    const reopened = await openSelect(trigger);
    reopened.querySelector<HTMLButtonElement>('button[aria-label="创建"]')!.click();
    await nextTick();
    expect(wrapper.emitted("action")).toEqual([["create"]]);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();

    const clearing = await openSelect(trigger);
    clearing.querySelector<HTMLButtonElement>('button[aria-label="清除选择"]')!.click();
    await nextTick();
    expect(wrapper.emitted("update:modelValue")).toEqual([[""]]);
  });

  it("远程搜索明确禁用时不显示输入框，回显当前选中项与加载结果标签", async () => {
    const selected = ref("initial");
    let signal: AbortSignal | undefined;
    const loader: WorkbenchSelectOptionLoader = async request => {
      signal = request.signal;
      return { items: ["plain", { value: "remote", label: "远程选项" }] };
    };
    const wrapper = mount({
      setup: () => () => h(WorkbenchSelect<false>, {
        modelValue: selected.value,
        loadOptions: loader,
        searchable: false,
        selectedOptions: [{ value: "initial", label: "已选项" }],
        "onUpdate:modelValue": value => { selected.value = value; },
      }),
    }, { attachTo: document.body });
    const trigger = wrapper.get("[data-workbench-select]");
    expect(trigger.text()).toBe("已选项");
    const popup = await openSelect(trigger);
    expect(popup.querySelector("input")).toBeNull();
    await flushPromises();
    expect(popup.querySelector('[data-option-value="plain"]')?.textContent).toContain("plain");
    await chooseSelect(trigger, "remote");
    expect(trigger.text()).toBe("远程选项");
    expect(signal).toBeDefined();
  });

  it("单选自动搜索且触摸打开时聚焦选项，旧多选复用同一浮层", async () => {
    const options = Array.from({ length: 12 }, (_, index) => "项 " + index);
    const single = mount(WorkbenchSelect<false>, { attachTo: document.body, props: { options } });
    const trigger = single.get("[data-workbench-select]");
    await trigger.trigger("pointerdown", { pointerType: "touch" });
    const popup = await openSelect(trigger);
    expect(popup.querySelector('input[type="search"]')).not.toBeNull();
    expect(document.activeElement?.getAttribute("role")).toBe("option");
    single.unmount();

    const multi = mount(WorkbenchMultiSelect, {
      attachTo: document.body,
      props: { modelValue: ["missing", options[0]!], options, menuClass: "selection-menu" },
    });
    const multiTrigger = multi.get("[data-workbench-select]");
    expect(multiTrigger.text()).toBe("missing, 项 0");
    const multiPopup = await openSelect(multiTrigger);
    expect(multiPopup.classList.contains("selection-menu")).toBe(true);
    expect(multiPopup.querySelector('[role="listbox"]')?.getAttribute("aria-multiselectable")).toBe("true");
    await chooseSelect(multiTrigger, options[1]!);
    expect(multi.emitted("update:modelValue")).toEqual([[["missing", "项 0", "项 1"]]]);
    expect(multiTrigger.attributes("aria-expanded")).toBe("true");
  });

  it("关闭选择器时取消在途加载，未打开时不向文档安装监听", async () => {
    const addListener = vi.spyOn(document, "addEventListener");
    const aborted = vi.fn();
    const loader: WorkbenchSelectOptionLoader = ({ signal }) => {
      signal.addEventListener("abort", aborted);
      return new Promise(() => {});
    };
    const wrapper = mount(WorkbenchSelect<false>, {
      attachTo: document.body,
      props: { loadOptions: loader },
    });
    expect(addListener.mock.calls.some(([type]) => type === "pointerdown")).toBe(false);
    const trigger = wrapper.get("[data-workbench-select]");
    await openSelect(trigger);
    const outside = document.createElement("button");
    document.body.append(outside);
    try {
      outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await nextTick();
      expect(aborted).toHaveBeenCalledOnce();
      expect(trigger.attributes("aria-expanded")).toBe("false");
    } finally {
      outside.remove();
      addListener.mockRestore();
    }
  });
});
