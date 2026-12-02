import { mount } from "@vue/test-utils";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { expect, it, vi } from "vitest";
import MessageContent from "./MessageContent.vue";
import StreamingMarkdown from "./StreamingMarkdown.vue";

it("冷、热 SSR 和首次水合都有相同的可读原文，加载后渲染当前输入", async () => {
  const text = "**正文**";
  const staticProps = { parts: [{ type: "text" as const, text }] };
  const streamProps = { text };
  const render = () =>
    renderToString(
      h("section", [
        h(MessageContent, staticProps),
        h(StreamingMarkdown, streamProps),
      ]),
    );
  const cold = await render();
  expect(cold).toContain(text);
  expect(cold).not.toContain("<strong>");
  const stream = mount(StreamingMarkdown, { props: streamProps });
  try {
    await stream.setProps({ text: "**更新后的正文**" });
    await vi.waitFor(() =>
      expect(stream.get("strong").text()).toBe("更新后的正文"),
    );
    expect(await render()).toBe(cold);
  } finally {
    stream.unmount();
  }
});

it("静态标签只作文本处理，流式链接继续使用其独立策略", async () => {
  const code = "x\n".repeat(51);
  const host = mount(MessageContent, {
    props: {
      parts: [{ type: "code", text: code }],
      labels: {
        copyCode: "<i>Copy</i>",
        expandCode: (n) => "Expand " + n,
        code: "Example",
      },
    },
  });
  const stream = mount(StreamingMarkdown, {
    props: {
      text: "[链接](https://example.org) [邮箱](mailto:a@example.org)\n\n```\n正在输入",
      labels: { code: "<i>Example</i>" },
    },
  });
  try {
    await vi.waitFor(() =>
      expect(host.get("summary").text()).toBe("Expand 52"),
    );
    expect(host.get("[data-copy-code]").text()).toBe("<i>Copy</i>");
    expect(host.find("i").exists()).toBe(false);
    await vi.waitFor(() =>
      expect(stream.get("a").attributes("rel")).toBe("noopener noreferrer"),
    );
    expect(stream.get("a").attributes("target")).toBe("_blank");
    expect(stream.findAll("a")).toHaveLength(1);
    expect(stream.get("pre").text()).toBe("正在输入");
    expect(stream.find("i").exists()).toBe(false);
    await stream.setProps({ labels: { code: "Code" } });
    await vi.waitFor(() =>
      expect(stream.get(".wb-code span").text()).toBe("Code"),
    );
  } finally {
    host.unmount();
    stream.unmount();
  }
});
