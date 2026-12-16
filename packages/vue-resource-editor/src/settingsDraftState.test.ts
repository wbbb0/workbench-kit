import { toRaw } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defineBoolean, defineNumber, defineObject, defineString } from "@workbench-kit/schema";
import {
  createSettingsDraftState,
  useSettingsDraftActions,
  type SettingsDraftResult,
  type SettingsDraftTransport,
} from "./index.js";

const schema = defineObject("设置", {
  server: defineObject("服务", {
    port: defineNumber("端口", 3031),
    enabled: defineBoolean("启用", false),
  }),
  providers: defineObject("供应商", {
    title: defineString("名称", "openai"),
  }),
});

function makeResult(
  version = 0,
  port: unknown = 3031,
  enabled = false,
  omitSchema = false,
): SettingsDraftResult {
  const settings = {
    revision: `file:${version}`,
    persistedRevision: "file",
    activeRevision: "file",
    activationStatus: "active" as const,
    draft: version ? { baseRevision: "file", conflicted: false } : null,
    overrides: version ? { server: { port, enabled } } : {},
    effective: {
      server: { port, enabled },
      providers: { title: "openai" },
    },
    secrets: {},
    issues: [],
    differences: version
      ? [{ path: ["server", "enabled"], before: false, after: enabled }]
      : [],
    ...(omitSchema ? {} : { schema }),
  };
  return {
    scopeKey: "settings",
    cursor: `stream:${version}`,
    settings,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("写时复制保留未改子树引用，离散控件立即同步且后台同步不锁保存按钮", async () => {
  let resolvePatch!: (res: SettingsDraftResult) => void;
  const transport: SettingsDraftTransport = {
    load: vi.fn(async () => makeResult(0)),
    patch: vi.fn(
      () =>
        new Promise<SettingsDraftResult>((done) => {
          resolvePatch = done;
        }),
    ),
    confirm: vi.fn(async () => makeResult(2, 3031, true, true)),
    cancel: vi.fn(async () => makeResult(2, 3031, false, true)),
  };

  const state = createSettingsDraftState({ transport });
  const bar = useSettingsDraftActions(state);
  await state.load();

  const untouchedRef = (state.values.value as Record<string, unknown>).providers;

  // 1. 离散布尔开关：0ms 立即反映差异计数并触发 patch，无需等待 250ms 防抖
  state.edit(["server", "enabled"], true);
  expect(bar.differenceCount.value).toBe(1);
  expect(bar.canConfirm.value).toBe(true);
  expect(bar.canCancel.value).toBe(true);
  expect((state.values.value as Record<string, unknown>).providers).toBe(untouchedRef);

  await vi.advanceTimersByTimeAsync(0);
  expect(transport.patch).toHaveBeenCalledTimes(1);
  expect(state.data.saving).toBe(true);
  // 后台 patch 进行中，保存与取消按钮不被锁定
  expect(state.data.committing).toBe(false);
  expect(bar.canConfirm.value).toBe(true);
  expect(bar.canCancel.value).toBe(true);

  // 返回时省略 schema，客户端自动沿用已加载的 schema
  resolvePatch(makeResult(1, 3031, true, true));
  await vi.advanceTimersByTimeAsync(0);
  expect(toRaw(state.data.snapshot?.schema)).toBe(schema);
  expect(state.data.saving).toBe(false);
  expect(bar.differenceCount.value).toBe(1);

  // 2. 连续数值输入仍走防抖，不提前发包，但差异按钮立即计数
  state.edit(["server", "port"], 8080);
  expect(bar.differenceCount.value).toBe(2);
  await vi.advanceTimersByTimeAsync(100);
  expect(transport.patch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(transport.patch).toHaveBeenCalledTimes(2);
  resolvePatch(makeResult(2, 8080, true, true));
  await vi.advanceTimersByTimeAsync(0);
  expect(toRaw(state.data.snapshot?.schema)).toBe(schema);
});

it("mergedDifferences 归并父子路径变更，不重复计数且覆盖旧叶子", async () => {
  const result = makeResult(1, 3031, true);
  result.settings.differences = [
    { path: ["server"], after: { port: 3031, enabled: true } },
    { path: ["providers", "title"], before: "openai", after: "vertex" },
  ];
  const state = createSettingsDraftState({
    transport: {
      load: vi.fn(async () => result),
      patch: vi.fn(async () => result),
      confirm: vi.fn(async () => result),
      cancel: vi.fn(async () => result),
    },
  });
  const bar = useSettingsDraftActions(state);
  await state.load();
  expect(bar.differenceCount.value).toBe(2);

  // 编辑已整段出现在差异里的子节点时，合并进父级差异而不增加数量
  state.edit(["server", "port"], 8080);
  expect(bar.differenceCount.value).toBe(2);
  expect(bar.differences.value[0]).toEqual({
    path: ["server"],
    after: { port: 8080, enabled: true },
    pending: true,
  });

  // 修改父级节点会替换并清理更深层的叶子差异
  state.edit(["providers"], { title: "anthropic" });
  expect(bar.differenceCount.value).toBe(2);
  expect(bar.differences.value.map((d) => d.path)).toEqual([
    ["server"],
    ["providers"],
  ]);
});

it("结构编辑以队列实际发送时的 SSE 版本为准", async () => {
  let receive!: Parameters<NonNullable<SettingsDraftTransport["subscribe"]>>[2];
  const patch = vi.fn<SettingsDraftTransport["patch"]>(async () => makeResult(2));
  const state = createSettingsDraftState({
    transport: {
      load: async () => makeResult(0),
      patch,
      confirm: async () => makeResult(2),
      cancel: async () => makeResult(2),
      subscribe: (_scope, _cursor, onDelta) => {
        receive = onDelta;
        return () => {};
      },
    },
  });
  await state.load();
  state.start();
  try {
    const onApplied = vi.fn();
    const edit = { type: "set", path: ["providers", "title"], value: "vertex" } as const;
    const old = state.applyStructure({ ...edit, path: [...edit.path] }, onApplied, "file:0");
    receive({
      scopeKey: "settings",
      cursor: "stream:1",
      delta: {
        type: "settings.patch",
        commandId: "external",
        baseRevision: "file:0",
        revision: "file:1",
        changes: [{ path: ["revision"], value: "file:1" }],
      },
    });
    expect(await old).toBe(false);
    expect(patch).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();

    expect(await state.applyStructure({ ...edit, path: [...edit.path] }, undefined, "file:1")).toBe(true);
    expect(patch).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ expectedRevision: "file:1" }),
      [{ ...edit }],
    );
  } finally {
    state.stop();
  }
});

it("结构编辑在刷新其他缓冲后拒绝旧版本，保留已写入的缓冲", async () => {
  let finish!: (result: SettingsDraftResult) => void;
  const patch = vi.fn<SettingsDraftTransport["patch"]>()
    .mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const state = createSettingsDraftState({
    transport: {
      load: async () => makeResult(0),
      patch,
      confirm: async () => makeResult(2),
      cancel: async () => makeResult(2),
    },
  });
  await state.load();
  state.edit(["server", "port"], 9090);
  const result = state.applyStructure(
    { type: "set", path: ["providers", "title"], value: "vertex" },
    undefined,
    "file:0",
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(patch).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ expectedRevision: "file:0" }),
    [expect.objectContaining({ path: ["server", "port"], value: 9090 })],
  );
  finish(makeResult(1, 9090));
  expect(await result).toBe(false);
  expect(patch).toHaveBeenCalledTimes(1);
  expect(state.values.value.server).toEqual({ port: 9090, enabled: false });
  expect(state.data.buffers.size).toBe(0);
});
