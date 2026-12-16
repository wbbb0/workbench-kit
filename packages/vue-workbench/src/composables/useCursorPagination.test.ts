import { ref } from "vue";
import { describe, expect, it } from "vitest";
import { useCursorPagination } from "./useCursorPagination";

describe("useCursorPagination", () => {
  it("uses previous cursors in sequence and starts over after reset", () => {
    const { cursor, page, hasPrevious, next, previous, reset } = useCursorPagination(() => "scope");
    previous();
    expect([cursor.value, page.value, hasPrevious.value]).toEqual([undefined, 1, false]);
    next("second");
    next("third");
    expect([cursor.value, page.value, hasPrevious.value]).toEqual(["third", 3, true]);
    previous();
    expect([cursor.value, page.value, hasPrevious.value]).toEqual(["second", 2, true]);
    next("updated-third");
    expect([cursor.value, page.value]).toEqual(["updated-third", 3]);
    reset();
    expect([cursor.value, page.value, hasPrevious.value]).toEqual([undefined, 1, false]);
  });

  it("invalidates the cursor immediately and clears history when a scope returns", () => {
    const scope = ref("first");
    const pagination = useCursorPagination(() => scope.value);
    pagination.next("second");
    scope.value = "other";
    expect([pagination.cursor.value, pagination.page.value, pagination.hasPrevious.value]).toEqual([undefined, 1, false]);
    pagination.next("other-second");
    scope.value = "first";
    expect([pagination.cursor.value, pagination.page.value, pagination.hasPrevious.value]).toEqual([undefined, 1, false]);
  });
});
