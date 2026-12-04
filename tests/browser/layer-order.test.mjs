import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { chromium } from "playwright";
import { build } from "vite";

test("SSR 内联组件样式先于全局 CSS 时表单控件仍保留组件外观", async (t) => {
  const file = path => fileURLToPath(new URL(path, import.meta.url));
  const result = await build({
    configFile: false,
    logLevel: "error",
    plugins: [vue()],
    build: {
      write: false,
      lib: { entry: file("../../packages/vue-resource-editor/src/components/SchemaNode.vue"), formats: ["es"] }
    }
  });
  const output = (Array.isArray(result) ? result[0] : result).output;
  const componentStyle = output.find(asset => asset.type === "asset" && asset.fileName.endsWith(".css"));
  assert.ok(componentStyle);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<input class="input-base"><button class="btn btn-primary">OK</button>');
  await page.addStyleTag({ content: componentStyle.source });
  // The SSR component style arrives first, then the consumer's reset and kit CSS.
  await page.addStyleTag({ content: "@layer base { input, button { border: 0; padding: 0 } }" });
  await page.addStyleTag({ path: file("../../packages/vue-workbench/src/style.css") });
  for (const control of await page.locator("input,button").all()) {
    assert.equal(await control.evaluate(el => getComputedStyle(el).borderTopWidth), "1px");
  }
});
