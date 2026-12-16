import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import vue from "@vitejs/plugin-vue";
import { createServer } from "vite";

test("原生表单和键盘顺序，窄屏触摸浮层及固定快捷操作", async (t) => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "error",
    plugins: [vue()],
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  t.after(() => server.close());
  const url = server.resolvedUrls.local[0] + "tests/browser/select.html";
  const browser = await chromium.launch();
  t.after(() => browser.close());

  const desktop = await browser.newPage();
  await desktop.goto(url);
  const trigger = desktop.locator("#select");
  const search = desktop.locator('input[type="search"]');
  await trigger.waitFor();
  assert.ok((await trigger.boundingBox()).width < (await desktop.locator("form").boundingBox()).width);
  const valid = () => desktop.locator("form").evaluate(form => form.reportValidity());
  assert.equal(await valid(), false);
  assert.equal(await trigger.evaluate(element => document.activeElement === element), true);
  await trigger.press("ArrowDown");
  await search.waitFor();
  await search.press("ArrowDown");
  const first = desktop.getByRole("option", { name: "第一个" });
  const last = desktop.getByRole("option", { name: "最后一个" });
  assert.equal(await first.evaluate(element => document.activeElement === element), true);
  await first.press("ArrowDown");
  assert.equal(await last.evaluate(element => document.activeElement === element), true);
  await last.press("Enter");
  await search.waitFor({ state: "detached" });
  assert.equal(await valid(), true);
  assert.equal(await desktop.locator("form").evaluate(form => new FormData(form).get("selected")), "last");

  await trigger.press("Enter");
  await search.waitFor();
  await search.press("Tab");
  await last.press("Tab");
  const create = desktop.getByRole("button", { name: "创建" });
  assert.equal(await create.evaluate(element => document.activeElement === element), true);
  await create.press("Tab");
  assert.equal(await desktop.locator("#after").evaluate(element => document.activeElement === element), true);
  assert.equal(await desktop.getByRole("dialog").count(), 0);

  const mobile = await browser.newPage({ viewport: { width: 320, height: 480 }, hasTouch: true, isMobile: true });
  await mobile.goto(url);
  await mobile.locator("#select").tap();
  const popup = mobile.getByRole("dialog");
  await popup.waitFor();
  const rect = await popup.boundingBox();
  assert.ok(rect && rect.x >= 8 && rect.x + rect.width <= 312 && rect.y >= 8);
  assert.equal(await mobile.evaluate(() => document.activeElement?.getAttribute("role")), "option");
  await mobile.getByRole("button", { name: "创建" }).tap();
  await popup.waitFor({ state: "detached" });
  assert.equal(await mobile.locator("#action").textContent(), "create");
});
