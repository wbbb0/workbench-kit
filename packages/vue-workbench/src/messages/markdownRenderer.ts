import MarkdownIt from "markdown-it";
import Token from "markdown-it/lib/token.mjs";
import hljs from "highlight.js/lib/common";
import type { MessageLabels } from "./labels";
import type { MessagePart } from "./types";
export { splitStreamingSource, splitStableBlocks } from "./streamingBlocks";

interface RenderContext {
  code: string;
  labels?: MessageLabels;
}

function createParser(streaming: boolean) {
  const md: MarkdownIt = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true,
    highlight(code, language): string {
      if (language && hljs.getLanguage(language)) {
        try {
          return hljs.highlight(code, { language }).value;
        } catch {
          // 无法高亮的代码仍以原文显示。
        }
      }
      return md.utils.escapeHtml(code);
    },
  });
  if (streaming) {
    md.validateLink = (url) => /^https?:\/\//i.test(url.trim());
    const link = md.renderer.rules.link_open;
    md.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
      tokens[index]!.attrSet("target", "_blank");
      tokens[index]!.attrSet("rel", "noopener noreferrer");
      return link
        ? link(tokens, index, options, env, renderer)
        : renderer.renderToken(tokens, index, options);
    };
  }
  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (
    tokens,
    index,
    options,
    env: RenderContext,
    renderer,
  ) => {
    const token = tokens[index]!;
    const body = fence(tokens, index, options, env, renderer);
    const escape = md.utils.escapeHtml;
    const copy = env.labels
      ? '<button type="button" data-copy-code>' +
        escape(env.labels.copyCode) +
        "</button>"
      : "";
    const code = codeFrame(escape(token.info || env.code), body, copy);
    if (env.labels) {
      const lines = token.content.split("\n").length;
      if (lines > 50 || token.content.length > 4000) {
        return (
          '<details><summary class="text-xs cursor-pointer py-2">' +
          escape(env.labels.expandCode(lines)) +
          "</summary>" +
          code +
          "</details>"
        );
      }
    }
    return code;
  };
  return md;
}

function codeFrame(label: string, body: string, copy = "") {
  return (
    '<div class="wb-code"><div class="flex items-center justify-between px-3 py-1 text-xs"><span>' +
    label +
    "</span>" +
    copy +
    "</div>" +
    body +
    "</div>"
  );
}

let contentParser: MarkdownIt | undefined;
let streamParser: MarkdownIt | undefined;

export function renderPart(
  part: Extract<MessagePart, { type: "text" | "code" }>,
  labels: MessageLabels,
) {
  const md = (contentParser ??= createParser(false));
  const context: RenderContext = { code: labels.code, labels };
  if (part.type === "text") return md.render(part.text, context);
  const token = new Token("fence", "code", 0);
  token.content = part.text;
  token.info = part.language ?? "";
  return md.renderer.render([token], md.options, context);
}

export function renderStreamingBlock(text: string, codeLabel: string) {
  const md = (streamParser ??= createParser(true));
  return md.render(text, { code: codeLabel } satisfies RenderContext);
}

export function renderOpenFence(code: string, label: string) {
  const md = (streamParser ??= createParser(true));
  const escape = md.utils.escapeHtml;
  return codeFrame(
    escape(label),
    "<pre><code>" + escape(code) + "</code></pre>",
  );
}
