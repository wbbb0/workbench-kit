import { expect, it } from "vitest";
import { timelineChange } from "./timelineChange";

it("万行历史的末条更新和声明有序的尾部追加仅读取边界 ID", () => {
  let reads = 0;
  const row = (value: number) => ({
    get id() {
      reads++;
      return String(value);
    },
  });
  const old = Array.from({ length: 10000 }, (_, i) => row(i));
  expect(timelineChange(old, [...old.slice(0, -1), row(9999)])).toEqual({
    added: 0,
    prepended: false,
  });
  expect(reads).toBeLessThan(10);
  const rows = old.concat(
    Array.from({ length: 100 }, (_, i) => row(i + 10000)),
  );
  reads = 0;
  expect(timelineChange(old, rows, true)).toEqual({
    added: 100,
    prepended: false,
  });
  expect(reads).toBeLessThan(10);
  reads = 0;
  expect(timelineChange(old, rows)).toEqual({ added: 100, prepended: false });
  expect(reads).toBeLessThan(3 * rows.length);
});

it("重排的旧行不计入新增，兼顾同批前插、追加与整体替换", () => {
  const rows = (ids: string) => [...ids].map((id) => ({ id }));
  const old = rows("ABCD");
  expect(timelineChange(old, rows("AXCDB"))).toEqual({
    added: 0,
    prepended: false,
  });
  expect(timelineChange(old, rows("XABCDY"))).toEqual({
    added: 1,
    prepended: true,
  });
  expect(timelineChange(old, rows("XYZ"))).toEqual({
    added: 0,
    prepended: false,
  });
  expect(timelineChange([], old)).toEqual({ added: 0, prepended: false });
});
