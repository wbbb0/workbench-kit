import { flushPromises } from "@vue/test-utils";
import { effectScope, ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import type { WorkbenchOptionLoader, WorkbenchOptionPage } from "../primitives/optionPickerTypes.js";
import { useOptionSource } from "./useOptionSource.js";

const first = { value: "1", label: "第一项" };
const second = { value: "2", label: "第二项" };

describe("useOptionSource", () => {
  it("仅在启用时加载，取消已失效的加载并舍弃迟到结果", async () => {
    const query = ref("");
    const enabled = ref(false);
    const pending: Array<(page: WorkbenchOptionPage) => void> = [];
    const load = vi.fn<WorkbenchOptionLoader>(() => new Promise(resolve => pending.push(resolve)));
    const scope = effectScope();
    const source = scope.run(() => useOptionSource({
      loadOptions: () => load,
      query: () => query.value,
      enabled: () => enabled.value,
    }))!;

    expect(load).not.toHaveBeenCalled();
    enabled.value = true;
    query.value = "第二";
    expect(load.mock.calls[0]?.[0].signal.aborted).toBe(true);
    expect(load.mock.calls[1]?.[0].query).toBe("第二");
    pending[1]?.({ items: [second] });
    pending[0]?.({ items: [first] });
    await flushPromises();
    expect(source.items.value).toEqual([second]);

    query.value = "其他";
    scope.stop();
    expect(load.mock.calls[2]?.[0].signal.aborted).toBe(true);
  });

  it("可以续载空页，保留失败游标，按值去重并终止循环游标", async () => {
    const load = vi.fn<WorkbenchOptionLoader>()
      .mockResolvedValueOnce({ items: [first], nextCursor: "empty" })
      .mockResolvedValueOnce({ items: [], nextCursor: "retry" })
      .mockRejectedValueOnce(new Error("temporary"))
      .mockResolvedValueOnce({ items: [first, second, second], nextCursor: "empty" });
    const scope = effectScope();
    const source = scope.run(() => useOptionSource({ loadOptions: () => load, query: () => "" }))!;
    await flushPromises();

    await source.loadMore();
    expect(source.hasMore.value).toBe(true);
    await source.loadMore();
    expect(source.error.value?.cause).toBeInstanceOf(Error);
    expect(source.items.value).toEqual([first]);
    await source.retry();
    expect(source.items.value).toEqual([first, second]);
    expect(source.hasMore.value).toBe(false);
    expect(load.mock.calls.map(([request]) => request.cursor)).toEqual([undefined, "empty", "retry", "retry"]);
    scope.stop();
  });
});
