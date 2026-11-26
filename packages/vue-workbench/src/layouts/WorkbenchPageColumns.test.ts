import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { h, nextTick } from "vue";
import WorkbenchPageColumns from "./WorkbenchPageColumns.vue";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorkbenchPageColumns", () => {
  it("多栏切换时不插入额外栏头标题，由上层工具栏统一承担导航标题", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
    const wrapper = mount(WorkbenchPageColumns, {
      props: {
        pages: [
          { key: "root", title: "全局配置" },
          { key: "proxies", title: "代理清单" },
        ],
      },
      slots: {
        default: ({ page }) => h("div", { "data-col": page.key }, page.title),
      },
    });
    try {
      await nextTick();
      expect(wrapper.findAll("[data-col]")).toHaveLength(2);
      expect(wrapper.findAll("header")).toHaveLength(0);
    } finally {
      wrapper.unmount();
    }
  });
});
