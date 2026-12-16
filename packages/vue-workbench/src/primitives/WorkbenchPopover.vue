<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";
import { containsFocusRegion, registerFocusPortal } from "../runtime/focusRegions.js";
import { WORKBENCH_RUNTIME_LAYERS } from "../runtime/layers.js";

const props = withDefaults(defineProps<{
  anchor: HTMLElement;
  label: string;
  autofocus?: boolean;
  id?: string;
  menuClass?: string;
  focusSearch?: boolean;
  matchAnchorWidth?: boolean;
  returnTabToAnchor?: boolean;
}>(), { autofocus: true, focusSearch: true });
const emit = defineEmits<{ close: [] }>();

const surface = useTemplateRef<HTMLDivElement>("surface");
const document = props.anchor.ownerDocument;
const view = document.defaultView;
const inset = 8;
const gap = 4;
let resize: ResizeObserver | undefined;
let unregisterFocusPortal: (() => void) | undefined;
let frame: number | undefined;
let closing = false;
let outside = false;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function position() {
  const element = surface.value;
  if (!element || !view) return;
  if (!props.anchor.isConnected) {
    close(true);
    return;
  }
  const viewport = view.visualViewport;
  const viewportLeft = (viewport?.offsetLeft ?? 0) + inset;
  const viewportTop = (viewport?.offsetTop ?? 0) + inset;
  const availableWidth = Math.max(0, (viewport?.width ?? view.innerWidth) - inset * 2);
  const availableHeight = Math.max(0, (viewport?.height ?? view.innerHeight) - inset * 2);
  const viewportRight = viewportLeft + availableWidth;
  const viewportBottom = viewportTop + availableHeight;

  element.style.maxWidth = `${availableWidth}px`;
  element.style.maxHeight = `${availableHeight}px`;
  const anchor = props.anchor.getBoundingClientRect();
  if (props.matchAnchorWidth) element.style.minWidth = `${Math.min(anchor.width, availableWidth)}px`;
  const { width, height } = element.getBoundingClientRect();
  const top = anchor.bottom + gap + height <= viewportBottom || anchor.top - gap - height < viewportTop
    ? anchor.bottom + gap
    : anchor.top - gap - height;
  const left = view.getComputedStyle(props.anchor).direction === "rtl" ? anchor.right - width : anchor.left;
  element.style.top = `${clamp(top, viewportTop, viewportBottom - height)}px`;
  element.style.left = `${clamp(left, viewportLeft, viewportRight - width)}px`;
  element.style.visibility = "visible";
}

function schedulePosition() {
  if (!view || frame !== undefined) return;
  frame = view.requestAnimationFrame(() => {
    frame = undefined;
    position();
  });
}

function close(fromOutside: boolean) {
  if (closing) return;
  closing = true;
  outside = fromOutside;
  emit("close");
}

function handleOutside(event: Event) {
  const path = event.composedPath();
  const element = surface.value;
  if (!element || path.includes(props.anchor) || path.includes(element)) return;
  if (event.target instanceof Element && containsFocusRegion(element, event.target)) return;
  close(true);
}

function handleTab(event: KeyboardEvent) {
  if (!props.returnTabToAnchor || event.key !== "Tab" || event.defaultPrevented) return;
  const element = surface.value;
  if (!element) return;
  const stops = [...element.querySelectorAll<HTMLElement>("button, input, a[href], select, textarea, [tabindex]")]
    .filter(target => !target.matches(":disabled") && target.tabIndex >= 0 && target.getClientRects().length > 0);
  const index = stops.indexOf(document.activeElement as HTMLElement);
  const next = index + (event.shiftKey ? -1 : 1);
  if (index >= 0 && stops[next]) return;
  close(false);
  props.anchor.focus({ preventScroll: true });
}

function handleKeys(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  const path = event.composedPath();
  if (!surface.value || (!path.includes(surface.value) && !path.includes(props.anchor))) return;
  event.preventDefault();
  close(false);
}

onMounted(() => {
  position();
  const element = surface.value;
  if (!element || closing) return;
  unregisterFocusPortal = registerFocusPortal(element, () => props.anchor);
  if (typeof ResizeObserver !== "undefined") {
    resize = new ResizeObserver(schedulePosition);
    resize.observe(element);
    resize.observe(props.anchor);
  }
  document.addEventListener("pointerdown", handleOutside, true);
  document.addEventListener("focusin", handleOutside, true);
  document.addEventListener("keydown", handleKeys);
  view?.addEventListener("resize", schedulePosition);
  view?.addEventListener("scroll", schedulePosition, true);
  view?.visualViewport?.addEventListener("resize", schedulePosition);
  view?.visualViewport?.addEventListener("scroll", schedulePosition);
  if (!element.contains(document.activeElement)) {
    const preferred = props.autofocus && (
      (props.focusSearch ? element.querySelector<HTMLElement>("[data-workbench-focus-search] input:not(:disabled)") : null)
      ?? element.querySelector<HTMLElement>("[data-workbench-autofocus]:not(:disabled)")
    );
    const firstOption = preferred && preferred.querySelector<HTMLElement>("[role='option'][tabindex='0']");
    (firstOption || preferred || element).focus({ preventScroll: true });
    if (firstOption) firstOption.scrollIntoView({ block: "nearest" });
  }
});

watch(() => props.anchor, (anchor, previous) => {
  resize?.unobserve(previous);
  resize?.observe(anchor);
  schedulePosition();
});

onBeforeUnmount(() => {
  unregisterFocusPortal?.();
  document.removeEventListener("pointerdown", handleOutside, true);
  document.removeEventListener("focusin", handleOutside, true);
  document.removeEventListener("keydown", handleKeys);
  view?.removeEventListener("resize", schedulePosition);
  view?.removeEventListener("scroll", schedulePosition, true);
  view?.visualViewport?.removeEventListener("resize", schedulePosition);
  view?.visualViewport?.removeEventListener("scroll", schedulePosition);
  if (frame !== undefined) view?.cancelAnimationFrame(frame);
  resize?.disconnect();

  const anchor = props.anchor;
  if (!outside && surface.value?.contains(document.activeElement)) {
    void nextTick(() => {
      if (anchor.isConnected && document.activeElement === document.body) anchor.focus({ preventScroll: true });
    });
  }
});
</script>

<template>
  <Teleport :to="document.body">
    <div
      :id="id"
      ref="surface"
      role="dialog"
      :aria-label="label"
      tabindex="-1"
      class="workbench-popover fixed flex min-h-0 flex-col overflow-auto overscroll-contain rounded-md border border-border-default bg-surface-elevated text-text-primary"
      :class="menuClass"
      :style="{ zIndex: WORKBENCH_RUNTIME_LAYERS.menuHost }"
      @keydown="handleTab"
    >
      <slot />
    </div>
  </Teleport>
</template>

<style scoped>
.workbench-popover {
  visibility: hidden;
  box-shadow: var(--shadow-popover);
}
</style>
