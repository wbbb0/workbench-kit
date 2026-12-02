import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import vue from "@vitejs/plugin-vue";
import { build, preview } from "vite";

test("普通页面、纯文本插槽和附件跳过富文本分块，静态与流式正文共享按需下载", async (t) => {
  const root = fileURLToPath(new URL("./", import.meta.url));
  const outDir = await mkdtemp(join(tmpdir(), "workbench-rich-text-"));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const config = {
    root,
    configFile: false,
    logLevel: "error",
    build: { outDir, rollupOptions: { input: join(root, "rich-text.html") } },
  };
  const result = await build({ ...config, plugins: [vue()] });
  const chunks = new Map(
    result.output
      .filter((file) => file.type === "chunk")
      .map((file) => [file.fileName, file]),
  );
  const heavy = new Set();
  for (const [name, chunk] of chunks) {
    if (
      Object.keys(chunk.modules).some((id) =>
        /\/node_modules\/(markdown-it|highlight\.js)\//.test(id),
      )
    )
      heavy.add(name);
  }
  assert.ok(heavy.size > 0);
  const initial = new Set();
  function visit(chunk) {
    if (initial.has(chunk.fileName)) return;
    initial.add(chunk.fileName);
    for (const name of chunk.imports)
      if (chunks.has(name)) visit(chunks.get(name));
  }
  for (const chunk of chunks.values()) if (chunk.isEntry) visit(chunk);
  assert.ok(initial.size > 0);
  assert.deepEqual(
    [...heavy].filter((name) => initial.has(name)),
    [],
  );

  const server = await preview({
    ...config,
    preview: { host: "127.0.0.1", port: 0 },
  });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const loaded = [];
  page.on("request", (request) => {
    const name = new URL(request.url()).pathname.slice(1);
    if (heavy.has(name)) loaded.push(name);
  });
  const select = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.resolvedUrls.local[0] + "rich-text.html");
  await page.getByText("普通设置", { exact: false }).first().waitFor();
  await select("references");
  await page.getByText("附件不可用：图片").waitFor();
  await select("plain");
  await page.getByText("自定义纯文本").waitFor();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(loaded, []);
  await select("markdown");
  await page.locator("strong").filter({ hasText: "异步正文" }).waitFor();
  await page.locator("pre .hljs-keyword").waitFor();
  await page.getByRole("button", { name: "复制代码" }).click();
  assert.equal(
    (await page.evaluate(() => navigator.clipboard.readText())).trim(),
    "const number = 42;",
  );
  assert.deepEqual(new Set(loaded), heavy);
  const downloads = loaded.length;
  await select("stream");
  await page.locator("strong").filter({ hasText: "预览" }).waitFor();
  assert.equal(loaded.length, downloads);
});
