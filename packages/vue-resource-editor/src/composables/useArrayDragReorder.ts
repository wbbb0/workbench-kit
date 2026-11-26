import { ref } from "vue";
import {
  canStartPointerDrag,
  usePointerDrag,
} from "@workbench-kit/vue-workbench";

export interface ArrayDragState {
  group: string;
  fromIndex: number;
  targetIndex: number;
}

const DRAG_ACTIVATION_DISTANCE = 4;

interface DragGroupSession {
  group: string;
  fromIndex: number;
  container?: HTMLElement;
  activated: boolean;
}

function measureGroupItems(container: HTMLElement | undefined, group: string) {
  const root = container ?? document;
  const spans = new Map<number, { top: number; bottom: number }>();
  for (const el of root.querySelectorAll<HTMLElement>("[data-drag-group]")) {
    if (el.dataset.dragGroup !== group) continue;
    const rawIndex = el.dataset.dragIndex;
    if (rawIndex === undefined) continue;
    const index = Number(rawIndex);
    if (!Number.isSafeInteger(index)) continue;
    const rect = el.getBoundingClientRect();
    const existing = spans.get(index);
    if (!existing) {
      spans.set(index, { top: rect.top, bottom: rect.bottom });
    } else {
      existing.top = Math.min(existing.top, rect.top);
      existing.bottom = Math.max(existing.bottom, rect.bottom);
    }
  }
  return [...spans.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, span]) => ({
      index,
      midY: (span.top + span.bottom) / 2,
    }));
}

export function useArrayDragReorder(
  onReorder: (group: string, fromIndex: number, toIndex: number) => void,
) {
  const activeDrag = ref<ArrayDragState | null>(null);

  const drag = usePointerDrag<DragGroupSession>({
    cursor: () => (activeDrag.value ? "grabbing" : ""),
    onMove(move) {
      const { state } = move;
      if (!state.activated) {
        if (Math.abs(move.deltaY) < DRAG_ACTIVATION_DISTANCE) return;
        state.activated = true;
      }
      const items = measureGroupItems(state.container, state.group);
      if (!items.length) return;
      let slot = items.length;
      for (let i = 0; i < items.length; i += 1) {
        if (move.event.clientY < items[i]!.midY) {
          slot = i;
          break;
        }
      }
      const targetIndex = slot > state.fromIndex ? slot - 1 : slot;
      activeDrag.value = {
        group: state.group,
        fromIndex: state.fromIndex,
        targetIndex,
      };
    },
    onEnd(end) {
      const current = activeDrag.value;
      activeDrag.value = null;
      if (
        end.cancelled ||
        !end.state.activated ||
        !current ||
        current.targetIndex === current.fromIndex
      ) {
        return;
      }
      onReorder(current.group, current.fromIndex, current.targetIndex);
    },
  });

  function startDrag(group: string, index: number, event: PointerEvent) {
    if (!canStartPointerDrag(event)) return;
    const container =
      (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>(
        "[data-drag-container]",
      ) ?? undefined;
    drag.start(event, {
      group,
      fromIndex: index,
      container,
      activated: false,
    });
  }

  function isDragging(group: string, index: number): boolean {
    return (
      activeDrag.value?.group === group &&
      activeDrag.value.fromIndex === index
    );
  }

  function dropPosition(
    group: string,
    index: number,
  ): "before" | "after" | null {
    const current = activeDrag.value;
    if (!current || current.group !== group) return null;
    if (
      current.targetIndex === current.fromIndex ||
      current.targetIndex !== index
    ) {
      return null;
    }
    return current.targetIndex < current.fromIndex ? "before" : "after";
  }

  function dropClasses(
    group: string,
    index: number,
    options: { allowBefore?: boolean; allowAfter?: boolean } = {},
  ): string[] {
    const classes: string[] = [];
    if (isDragging(group, index)) classes.push("opacity-50");
    const pos = dropPosition(group, index);
    if (pos === "before" && options.allowBefore !== false) {
      classes.push("shadow-[inset_0_2px_0_0_var(--color-accent)]");
    } else if (pos === "after" && options.allowAfter !== false) {
      classes.push("shadow-[inset_0_-2px_0_0_var(--color-accent)]");
    }
    return classes;
  }

  return {
    activeDrag,
    startDrag,
    isDragging,
    dropPosition,
    dropClasses,
  };
}
