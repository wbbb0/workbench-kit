import { h } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import MessageComposer from "./MessageComposer.vue";

describe.each(["inline", "stacked"] as const)("MessageComposer %s", (layout) => {
  it("禁止提交时保留可编辑草稿和原生长度限制，所有提交入口共用发送条件", async () => {
    const host = mount(MessageComposer, {
      attachTo: document.body,
      props: {
        layout, maxlength: 9, modelValue: "草稿", submitDisabled: true, showSubmitLabel: true,
        labels: { submit: "Send", submitting: "Sending", draft: "Draft", placeholder: "Message", addAttachment: "Attach" },
        attachmentButton: true,
      },
    });
    try {
      const input = host.get("textarea");
      const button = host.get<HTMLButtonElement>('button[type="submit"]');
      expect(input.element.maxLength).toBe(9);
      expect(input.attributes("aria-label")).toBe("Draft");
      expect(input.attributes("placeholder")).toBe("Message");
      expect(host.find('button[aria-label="Attach"]').exists()).toBe(true);
      expect(button.text()).toBe("Send");
      expect(button.element.disabled).toBe(true);
      await input.setValue("仍可编辑");
      expect(host.emitted("update:modelValue")?.at(-1)).toEqual(["仍可编辑"]);
      button.element.click();
      await input.trigger("keydown", { key: "Enter" });
      await host.get("form").trigger("submit");
      expect(host.emitted("submit")).toBeUndefined();

      await host.setProps({ busy: true, submitDisabled: false });
      expect(button.text()).toBe("Sending");
      expect(button.element.disabled).toBe(true);
      await host.setProps({ busy: false, submitLabel: "Continue", modelValue: "", hasAttachments: true });
      expect(button.text()).toBe("Continue");
      expect(button.element.disabled).toBe(false);
      await input.trigger("keydown", { key: "Enter", isComposing: true });
      await input.trigger("keydown", { key: "Enter", keyCode: 229 });
      await input.trigger("keydown", { key: "Enter", shiftKey: true });
      expect(host.emitted("submit")).toBeUndefined();
      await input.trigger("keydown", { key: "Enter" });
      expect(host.emitted("submit")).toHaveLength(1);
    } finally {
      host.unmount();
    }
  });

  it("主操作可以提供独立停止按钮，单次点击触发一次", async () => {
    const stop = vi.fn();
    const host = mount(MessageComposer, {
      attachTo: document.body,
      props: { layout, modelValue: "下一条草稿", submitDisabled: true },
      slots: {
        primaryAction: ({ canSubmit }: { canSubmit: boolean }) =>
          h("button", { type: "button", onClick: stop, "data-submit-allowed": String(canSubmit) }, "Stop"),
      },
    });
    try {
      expect(host.find('button[type="submit"]').exists()).toBe(false);
      const action = host.get<HTMLButtonElement>("button");
      expect(action.attributes("data-submit-allowed")).toBe("false");
      action.element.click();
      await host.get("textarea").trigger("keydown", { key: "Enter" });
      expect(stop).toHaveBeenCalledTimes(1);
      expect(host.emitted("submit")).toBeUndefined();
    } finally {
      host.unmount();
    }
  });
});
