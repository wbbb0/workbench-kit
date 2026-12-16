import { computed, onScopeDispose, shallowRef, watch } from "vue";
import type { WorkbenchOption, WorkbenchOptionLoader } from "../primitives/optionPickerTypes.js";

export function useOptionSource({ loadOptions, query, enabled = () => true }: {
  loadOptions: () => WorkbenchOptionLoader | undefined;
  query: () => string;
  enabled?: () => boolean;
}) {
  const items = shallowRef<readonly WorkbenchOption[]>([]);
  const loading = shallowRef(false);
  const error = shallowRef<{ cause: unknown } | null>(null);
  const nextCursor = shallowRef<string>();
  const completedCursors = new Set<string | undefined>();
  const seenValues = new Set<string>();
  let request: AbortController | undefined;

  function reset() {
    request?.abort();
    request = undefined;
    completedCursors.clear();
    seenValues.clear();
    items.value = [];
    nextCursor.value = undefined;
    loading.value = false;
    error.value = null;
  }

  async function loadPage(cursor?: string) {
    const load = loadOptions();
    if (!load || !enabled() || request) return;
    const current = new AbortController();
    request = current;
    loading.value = true;
    error.value = null;
    try {
      const page = await load({ query: query(), cursor, signal: current.signal });
      if (request !== current) return;
      const additions: WorkbenchOption[] = [];
      for (const item of page.items) {
        if (seenValues.has(item.value)) continue;
        seenValues.add(item.value);
        additions.push(item);
      }
      completedCursors.add(cursor);
      nextCursor.value = completedCursors.has(page.nextCursor) ? undefined : page.nextCursor;
      if (additions.length) items.value = [...items.value, ...additions];
    } catch (cause) {
      if (request === current) error.value = { cause };
    } finally {
      if (request === current) {
        request = undefined;
        loading.value = false;
      }
    }
  }

  watch([loadOptions, query, enabled], ([load, , active]) => {
    reset();
    if (load && active) void loadPage();
  }, { immediate: true, flush: "sync" });
  onScopeDispose(reset);

  const hasMore = computed(() => nextCursor.value !== undefined);
  function loadMore() {
    if (hasMore.value && !error.value) return loadPage(nextCursor.value);
  }
  function retry() {
    if (error.value) return loadPage(nextCursor.value);
  }

  return { items, loading, error, hasMore, loadMore, retry };
}
