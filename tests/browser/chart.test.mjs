import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import vue from "@vitejs/plugin-vue";
import { build, preview } from "vite";

test("图表按需绘制，键盘可选取缺失数据所在日期", async (t) => {
  const root = fileURLToPath(new URL("./", import.meta.url));
  const outDir = await mkdtemp(join(tmpdir(), "workbench-chart-"));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  const config = {
    root,
    configFile: false,
    logLevel: "error",
    build: { outDir, rollupOptions: { input: join(root, "chart.html") } }
  };
  const result = await build({ ...config, plugins: [vue()] });
  const chunks = new Map(result.output.filter((file) => file.type === "chunk").map((chunk) => [chunk.fileName, chunk]));
  const chartChunks = new Set();
  for (const [name, chunk] of chunks) {
    const modules = Object.keys(chunk.modules);
    if (modules.some((id) => /\/node_modules\/@unovis\//.test(id))) chartChunks.add(name);
    assert.ok(modules.every((id) => !/\/node_modules\/(?:maplibre-gl|leaflet)\//.test(id)));
  }
  assert.ok(chartChunks.size > 0);
  const initial = new Set();
  function visit(chunk) {
    if (initial.has(chunk.fileName)) return;
    initial.add(chunk.fileName);
    for (const name of chunk.imports) if (chunks.has(name)) visit(chunks.get(name));
  }
  for (const chunk of chunks.values()) if (chunk.isEntry) visit(chunk);
  assert.deepEqual([...chartChunks].filter((name) => initial.has(name)), []);

  const server = await preview({ ...config, preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const loaded = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const name = new URL(request.url()).pathname.slice(1);
    if (chartChunks.has(name)) loaded.push(name);
  });

  const select = (name) => page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.resolvedUrls.local[0] + "chart.html");
  await page.getByText("普通设置").waitFor();
  await select("slot");
  await page.getByText("自定义图表").waitFor();
  await select("empty");
  await page.getByText("暂无数据").waitFor();
  assert.deepEqual(loaded, []);

  await select("grouped-bar");
  const svg = page.locator("[data-vis-xy-container] svg");
  const first = page.getByRole("button", { name: /^12月1日/ });
  const missing = page.getByRole("button", { name: /12月2日，本期 —，前期 15，费率未知/ });
  await first.waitFor();
  assert.deepEqual(new Set(loaded), chartChunks);
  assert.equal(await svg.locator('path[unovis-series-key]').count(), 6);
  await first.focus();
  await first.press("ArrowRight");
  assert.equal(await missing.evaluate((button) => document.activeElement === button), true);
  await missing.press("Enter");
  assert.equal(await missing.getAttribute("aria-pressed"), "true");

  await select("stacked-bar");
  await page.waitForFunction(() => document.querySelectorAll('svg path[unovis-series-key]').length === 4);
  await select("line");
  const lines = svg.locator('g[unovis-series-key] > path[stroke]');
  await lines.first().waitFor();
  assert.equal(await lines.count(), 2);
  assert.equal(await svg.locator('g[unovis-series-key] > g > path').count(), 5);

  const wide = (await first.boundingBox()).width;
  await page.setViewportSize({ width: 380, height: 600 });
  await page.waitForFunction((originalWidth) => {
    const button = document.querySelector('[aria-label^="12月1日"]');
    return button && button.getBoundingClientRect().width < originalWidth;
  }, wide);
  const color = () => lines.first().evaluate((path) => getComputedStyle(path).stroke);
  const lightColor = await color();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  assert.notEqual(await color(), lightColor);
  assert.deepEqual(errors, []);
});
