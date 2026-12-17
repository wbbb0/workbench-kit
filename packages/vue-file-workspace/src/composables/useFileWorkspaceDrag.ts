import { onBeforeUnmount, onMounted, shallowRef } from "vue";
import type { FileLocation, FileOperationSource } from "../operations.js";
import { FILE_WORKSPACE_DRAG_TYPE, readFileDrop, writeFileDrag, type FileDropPayload } from "./useFileDrop.js";

export type FileWorkspaceDropEffect = "copy" | "move" | "none";
type AllowedEffect = Exclude<FileWorkspaceDropEffect, "none">;

export interface FileWorkspaceDragOptions {
  effect: (target: FileLocation, event: DragEvent, source: FileOperationSource | null, internal: boolean) => FileWorkspaceDropEffect;
  describeTarget?: (target: FileLocation) => string;
  onDrop: (target: FileLocation, payload: FileDropPayload, mode: AllowedEffect, event: DragEvent) => void | Promise<void>;
  onError?: (error: unknown) => void;
}

interface DragIntent {
  event: DragEvent;
  internal: boolean;
  source: FileOperationSource | null;
}

interface DropHit {
  target: FileLocation;
  blocked?: boolean;
  expand?: () => void;
}

type ResolveDrop = (element: Element, event: DragEvent) => DropHit | null;

interface AcceptedHit {
  area: HTMLElement;
  target: FileLocation;
  mode: AllowedEffect;
  internal: boolean;
}

const handledHoverEvents = new WeakSet<DragEvent>();

function transferKind(data: DataTransfer | null): "internal" | "external" | null {
  const types = Array.from(data?.types ?? []);
  if (types.includes(FILE_WORKSPACE_DRAG_TYPE)) return "internal";
  if (types.includes("Files")) return "external";
  return null;
}

function sameLocation(a: FileLocation, b: FileLocation) {
  return a.rootId === b.rootId && a.path === b.path;
}

function sameModifiers(a: MouseEvent | KeyboardEvent, b: MouseEvent | KeyboardEvent) {
  return a.ctrlKey === b.ctrlKey && a.metaKey === b.metaKey && a.altKey === b.altKey && a.shiftKey === b.shiftKey;
}

function scrollContainer(area: HTMLElement) {
  for (let element: HTMLElement | null = area; element; element = element.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(element).overflowY)) return element;
  }
  return null;
}

/** 共享树和文件列表的原生拖放会话。业务只提供位置权限、路径显示和执行操作。 */
export function useFileWorkspaceDrag(options: FileWorkspaceDragOptions) {
  const intent = shallowRef<DragIntent | null>(null);
  const hit = shallowRef<AcceptedHit | null>(null);
  const point = shallowRef({ x: 0, y: 0 });
  const regions = new Map<HTMLElement, ResolveDrop>();
  let local: { source: FileOperationSource; serialized: string } | null = null;
  let lastEvent: DragEvent | null = null;
  let area: HTMLElement | null = null;
  let scroller: HTMLElement | null = null;
  let hoverTimer: number | undefined;
  let expandTarget: FileLocation | null = null;
  let scrollFrame: number | undefined;
  let depth = 0;
  let suppressed = false;
  let disposed = false;
  let dropGeneration = 0;

  function start(source: FileOperationSource, event: DragEvent) {
    if (!event.dataTransfer || event.defaultPrevented) return;
    clear();
    suppressed = false;
    const serialized = JSON.stringify(source);
    writeFileDrag(event.dataTransfer, source);
    local = { source: JSON.parse(serialized) as FileOperationSource, serialized };
    intent.value = { event, source: local.source, internal: true };
  }

  function modeFor(target: FileLocation, current: DragIntent): FileWorkspaceDropEffect {
    const mode = options.effect(target, current.event, current.source, current.internal);
    return !current.internal && mode !== "none" ? "copy" : mode;
  }

  function effectFor(target: FileLocation | null, blocked = false) {
    if (!intent.value) return null;
    return target && !blocked ? modeFor(target, intent.value) : "none";
  }

  function isTarget(target: FileLocation | null, owner?: HTMLElement | null) {
    return !!target && !!hit.value && (owner === undefined || owner === hit.value.area) && sameLocation(hit.value.target, target);
  }

  function register(owner: HTMLElement, resolve: ResolveDrop) {
    regions.set(owner, resolve);
    return () => {
      regions.delete(owner);
      if (area === owner) {
        updateHit(null, null, "none");
        setArea(null);
      }
    };
  }

  function resolveTarget(element: EventTarget | null, event: DragEvent) {
    for (let node = element instanceof Element ? element : null; node; node = node.parentElement) {
      if (!(node instanceof HTMLElement)) continue;
      const resolve = regions.get(node);
      if (resolve) return { owner: node, result: resolve(element as Element, event) };
    }
    return { owner: null, result: null };
  }

  function stopExpansion() {
    window.clearTimeout(hoverTimer);
    hoverTimer = undefined;
    expandTarget = null;
  }

  function updateHit(owner: HTMLElement | null, result: DropHit | null, mode: FileWorkspaceDropEffect) {
    if (!owner || !result || mode === "none" || !intent.value) {
      if (hit.value) hit.value = null;
      stopExpansion();
      return;
    }
    const previous = hit.value;
    if (!previous || previous.area !== owner || previous.mode !== mode || previous.internal !== intent.value.internal || !sameLocation(previous.target, result.target)) {
      hit.value = { area: owner, target: result.target, mode, internal: intent.value.internal };
    }
    if (!result.expand) {
      stopExpansion();
    } else if (!expandTarget || !sameLocation(expandTarget, result.target)) {
      stopExpansion();
      expandTarget = result.target;
      hoverTimer = window.setTimeout(() => {
        const mode = effectFor(result.target, result.blocked);
        if (mode && mode !== "none") result.expand?.();
      }, 650);
    }
  }

  function setArea(owner: HTMLElement | null) {
    if (area === owner) return;
    area = owner;
    scroller = owner ? scrollContainer(owner) : null;
  }

  function updateHover(element: EventTarget | null, event: DragEvent) {
    const { owner, result } = resolveTarget(element, event);
    const mode = result && !result.blocked && intent.value ? modeFor(result.target, { ...intent.value, event }) : "none";
    setArea(owner);
    updateHit(owner, result, mode);
    return { owner, mode };
  }

  function scrollAtEdge() {
    scrollFrame = undefined;
    if (!scroller || !lastEvent) return;
    const rect = scroller.getBoundingClientRect();
    const y = lastEvent.clientY;
    if (y < rect.top || y > rect.bottom) return;
    const edge = Math.min(48, rect.height / 3);
    if (edge <= 0) return;
    const distance = Math.max(0, edge - (y - rect.top), edge - (rect.bottom - y));
    if (!distance) return;
    const previous = scroller.scrollTop;
    scroller.scrollTop += Math.ceil(distance / edge * 16) * (y - rect.top < edge ? -1 : 1);
    if (scroller.scrollTop === previous) return;
    updateHover(document.elementFromPoint(lastEvent.clientX, y), lastEvent);
    scheduleScroll();
  }

  function scheduleScroll() {
    if (scroller && scrollFrame === undefined) scrollFrame = window.requestAnimationFrame(scrollAtEdge);
  }

  function clearHover() {
    if (scrollFrame !== undefined) window.cancelAnimationFrame(scrollFrame);
    scrollFrame = undefined;
    setArea(null);
    lastEvent = null;
    stopExpansion();
    hit.value = null;
    intent.value = null;
  }

  function clear() {
    clearHover();
    local = null;
    depth = 0;
  }

  function onHover(event: DragEvent) {
    const kind = transferKind(event.dataTransfer);
    if (!kind) return;
    event.preventDefault();
    if (event.type === "dragenter") {
      if (!depth) suppressed = false;
      depth++;
    }
    if (suppressed) {
      event.dataTransfer!.dropEffect = "none";
      return;
    }
    const internal = kind === "internal";
    const source = internal ? local?.source ?? null : null;
    if (!intent.value || intent.value.source !== source || intent.value.internal !== internal || !sameModifiers(intent.value.event, event)) {
      intent.value = { event, source, internal };
    }
    lastEvent = event;
    if (point.value.x !== event.clientX || point.value.y !== event.clientY) point.value = { x: event.clientX, y: event.clientY };
    const { owner, mode } = updateHover(event.target, event);
    if (owner || !handledHoverEvents.has(event)) event.dataTransfer!.dropEffect = mode;
    if (owner) handledHoverEvents.add(event);
    scheduleScroll();
  }

  function onLeave(event: DragEvent) {
    if (!transferKind(event.dataTransfer) && !intent.value && !suppressed) return;
    depth = Math.max(0, depth - 1);
    if (event.relatedTarget instanceof Node && document.contains(event.relatedTarget)) return;
    if (!depth || event.target === document || event.target === document.documentElement ||
        event.clientX < 0 || event.clientY < 0 || event.clientX >= window.innerWidth || event.clientY >= window.innerHeight) {
      depth = 0;
      suppressed = false;
      clearHover();
    }
  }

  function finish() {
    suppressed = false;
    clear();
  }

  function cancel() {
    dropGeneration++;
    finish();
  }

  function onBlur() {
    depth = 0;
    suppressed = false;
    clearHover();
  }

  function onDrop(event: DragEvent) {
    const data = event.dataTransfer;
    const kind = transferKind(data);
    if (!data || !kind) return;
    event.preventDefault();
    const generation = dropGeneration;
    const { owner, result } = resolveTarget(event.target, event);
    if (!owner) {
      finish();
      return;
    }
    event.stopPropagation();
    const internal = kind === "internal";
    const source = internal && local?.serialized === data.getData(FILE_WORKSPACE_DRAG_TYPE) ? local.source : null;
    const mode = !suppressed && result && !result.blocked ? modeFor(result.target, { event, internal, source }) : "none";
    data.dropEffect = mode;
    finish();
    if (!result || mode === "none") return;
    void readFileDrop(data).then(payload => {
      if (!disposed && generation === dropGeneration) return options.onDrop(result.target, payload, mode, event);
    }).catch(error => { if (!disposed && generation === dropGeneration) options.onError?.(error); });
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (!intent.value) return;
      event.preventDefault();
      event.stopPropagation();
      suppressed = true;
      clearHover();
      local = null;
      return;
    }
    if (!intent.value || !lastEvent || sameModifiers(event, lastEvent)) return;
    const previous = lastEvent;
    const updated = new DragEvent("dragover", {
      dataTransfer: previous.dataTransfer, clientX: previous.clientX, clientY: previous.clientY,
      ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey
    });
    intent.value = { ...intent.value, event: updated };
    lastEvent = updated;
    updateHover(document.elementFromPoint(updated.clientX, updated.clientY), updated);
  }

  onMounted(() => {
    window.addEventListener("dragstart", finish, true);
    window.addEventListener("dragenter", onHover, true);
    window.addEventListener("dragover", onHover, true);
    window.addEventListener("dragleave", onLeave, true);
    window.addEventListener("dragend", finish, true);
    window.addEventListener("drop", onDrop, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", finish, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
  });
  onBeforeUnmount(() => {
    disposed = true;
    window.removeEventListener("dragstart", finish, true);
    window.removeEventListener("dragenter", onHover, true);
    window.removeEventListener("dragover", onHover, true);
    window.removeEventListener("dragleave", onLeave, true);
    window.removeEventListener("dragend", finish, true);
    window.removeEventListener("drop", onDrop, true);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("pointerdown", finish, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKey, true);
    cancel();
  });

  function feedback(owner: HTMLElement | null) {
    const current = hit.value;
    if (!current || current.area !== owner) return null;
    return {
      action: !current.internal ? "上传到" : current.mode === "move" ? "移动到" : "复制到",
      path: options.describeTarget?.(current.target) ?? (current.target.path || "/"),
      ...point.value
    };
  }

  return { start, cancel, register, effectFor, isTarget, feedback, isActive: () => !!intent.value };
}

export type FileWorkspaceDrag = ReturnType<typeof useFileWorkspaceDrag>;
