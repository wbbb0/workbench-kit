import { computed, ref, watch } from "vue";

/** 保存当前查询的续页游标。查询范围变更时同步返回第一页。 */
export function useCursorPagination(scope: () => string) {
  const history = ref<string[]>([]);
  const cursor = computed((): string | undefined => history.value.at(-1));
  const page = computed(() => history.value.length + 1);
  const hasPrevious = computed(() => history.value.length > 0);

  function next(cursor: string) {
    history.value.push(cursor);
  }

  function previous() {
    history.value.pop();
  }

  function reset() {
    history.value = [];
  }

  watch(scope, reset, { flush: "sync" });
  return { cursor, page, hasPrevious, next, previous, reset };
}
