import { nextTick, ref, shallowRef, watch, type Ref } from "vue";
import type { VListHandle } from "virtua/vue";
import type { ReadingAnchor } from "./types";
interface ViewportControls {
  viewport: Ref<HTMLElement | undefined>;
  content: () => HTMLElement | undefined;
  older?: () => void;
  newer?: () => void;
  latest?: () => void;
  onUserScroll?: () => void;
}

/** 自绘列表可共用稳定行锚点、跟随、未读与分页边缘检测。 */
export function useMessageViewport(
  list: Ref<VListHandle | undefined>,
  items: () => readonly { id: string }[],
  active: () => boolean,
  onAnchor: (anchor: ReadingAnchor) => void,
  controls?: ViewportControls,
) {
  const following = ref(true);
  const previousAnchor = shallowRef<ReadingAnchor>();
  const restoring = ref(false);
  const unread = ref(0);
  let frame: number | undefined;
  let revision = 0;
  let anchorIndex: number | undefined;
  function capture() {
    const view = list.value;
    if (!view || !items().length) return;
    const index = view.findItemIndex(view.scrollOffset),
      row = items()[index];
    if (!row) return;
    // 新的阅读位置取代尚未执行的异步恢复。
    revision++;
    restoring.value = false;
    const anchor = {
      id: row.id,
      offset: view.scrollOffset - view.getItemOffset(index),
      // 只容忍像素取整误差；靠近底部不代表用户仍想跟随。
      bottom: view.scrollSize - view.viewportSize - view.scrollOffset <= 1,
    };
    anchorIndex = index;
    following.value = anchor.bottom;
    previousAnchor.value = anchor;
    onAnchor(anchor);
  }
  async function restore(anchor?: ReadingAnchor) {
    const current = ++revision;
    await nextTick();
    if (current !== revision) return;
    const view = list.value;
    if (!view || !active()) {
      restoring.value = false;
      return;
    }
    restoring.value = true;
    following.value = anchor?.bottom ?? true;
    previousAnchor.value = anchor;
    if (!anchor || anchor.bottom) {
      anchorIndex = undefined;
      view.scrollToIndex(Math.max(0, items().length - 1), { align: "end" });
    } else {
      const index = items().findIndex((row) => row.id === anchor.id);
      anchorIndex = index < 0 ? undefined : index;
      if (index >= 0) view.scrollToIndex(index, { offset: anchor.offset });
    }
    await nextTick();
    if (current === revision) restoring.value = false;
  }
  function cancelFrame() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }
  function scroll() {
    if (!active() || restoring.value) return;
    controls?.onUserScroll?.();
    cancelFrame();
    capture();
    const view = list.value;
    if (view && view.scrollOffset < 180) controls?.older?.();
    if (view && view.scrollSize - view.viewportSize - view.scrollOffset < 180)
      controls?.newer?.();
    if (following.value) unread.value = 0;
  }
  function latest() {
    unread.value = 0;
    following.value = true;
    controls?.latest?.();
    void restore();
  }
  function changed(
    change: { added: number; prepended: boolean },
    anchor?: ReadingAnchor,
  ) {
    if (following.value) {
      void restore();
      return;
    }
    unread.value += change.added;
    const target = previousAnchor.value ?? anchor;
    const moved =
      target &&
      !target.bottom &&
      previousAnchor.value?.id === target.id &&
      anchorIndex !== undefined &&
      items()[anchorIndex]?.id !== target.id;
    if (change.prepended || moved) void restore(target);
  }
  if (controls) {
    watch(
      [controls.viewport, controls.content, active],
      ([viewport, content, enabled], _, clean) => {
        if (!viewport || !content || !enabled) return;
        const observer = new ResizeObserver(() => {
          if (!active() || !following.value) return;
          cancelFrame();
          frame = requestAnimationFrame(() => {
            frame = undefined;
            if (active() && following.value) void restore();
          });
        });
        observer.observe(viewport);
        observer.observe(content);
        clean(() => {
          observer.disconnect();
          cancelFrame();
        });
      },
      { immediate: true, flush: "post" },
    );
  }
  return {
    following,
    previousAnchor,
    restoring,
    unread,
    capture,
    restore,
    scroll,
    latest,
    changed,
  };
}
