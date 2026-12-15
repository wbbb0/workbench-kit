import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import WorkbenchPinnedNotice from "./WorkbenchPinnedNotice.vue";

it("容器顶部常驻提示默认使用警告级别，操作由宿主提供", () => {
  const wrapper = mount(WorkbenchPinnedNotice, {
    attrs: { "aria-label": "待处理事项" },
    slots: { default: "当前只读", actions: "<button>详情</button>" }
  });
  const notice = wrapper.get('[role="status"]');
  expect(notice.attributes("aria-label")).toBe("待处理事项");
  expect(notice.classes()).toContain("sticky");
  expect(notice.get(".text-warning").text()).toContain("当前只读");
  expect(notice.get("button").text()).toBe("详情");
  expect(notice.get("svg").attributes("aria-hidden")).toBe("true");
});

it("四种级别共用主题颜色，切换级别不创建临时通知或额外操作", async () => {
  const wrapper = mount(WorkbenchPinnedNotice, { slots: { default: "当前状态" } });
  for (const level of ["info", "success", "warning", "error"] as const) {
    await wrapper.setProps({ level });
    expect(wrapper.get(".text-" + (level === "error" ? "danger" : level)).text()).toBe("当前状态");
    expect(wrapper.find("button").exists()).toBe(false);
  }
});
