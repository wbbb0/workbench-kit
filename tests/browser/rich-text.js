import { createApp, defineComponent, h, ref } from "vue";
import {
  WorkbenchRoot,
  defineWorkbenchView,
  MessageContent,
  MessageTimeline,
  StreamingMarkdown,
} from "@workbench-kit/vue";

const page = defineComponent({
  setup() {
    const mode = ref("ordinary");
    const row = {
      id: "one",
      kind: "message",
      version: 0,
      parts: [{ type: "text", text: "正文" }],
    };
    const rich = {
      type: "text",
      text: "**异步正文**\n\n```js\nconst number = 42;\n```",
    };
    return () =>
      h("section", [
        ...["ordinary", "references", "plain", "markdown", "stream"].map(
          (name) => h("button", { onClick: () => (mode.value = name) }, name),
        ),
        mode.value === "references"
          ? h(MessageContent, {
              parts: [
                { type: "reference", id: "file", label: "文件" },
                { type: "image", label: "图片" },
              ],
            })
          : mode.value === "plain"
            ? h(
                "div",
                { style: "height:300px;display:flex;flex-direction:column" },
                [
                  h(
                    MessageTimeline,
                    { items: [row] },
                    { content: () => "自定义纯文本" },
                  ),
                ],
              )
            : mode.value === "markdown"
              ? h(MessageContent, { parts: [rich] })
              : mode.value === "stream"
                ? h(StreamingMarkdown, { text: "**预览**" })
                : "普通设置",
      ]);
  },
});
const view = defineWorkbenchView({
  id: "settings",
  title: "设置",
  areas: { mainArea: page },
});
createApp({
  render: () =>
    h(WorkbenchRoot, {
      view,
      navItems: [],
      activeNavItemId: "settings",
      topbarMenus: [],
      statusbarItems: [],
    }),
}).mount("#app");
