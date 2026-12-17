import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import FileEntryList from "./FileEntryList.vue";
import FileTree from "./FileTree.vue";
import type { FileWorkspaceEntry } from "./operations.js";
import { FILE_WORKSPACE_DRAG_TYPE } from "./composables/useFileDrop.js";
import { useFileWorkspaceDrag, type FileWorkspaceDrag } from "./composables/useFileWorkspaceDrag.js";

const location = { rootId: "root", path: "current" };
const file = { path: "current/report", name: "report", kind: "file" } satisfies FileWorkspaceEntry;
const folder = { path: "current/folder", name: "folder", kind: "directory" } satisfies FileWorkspaceEntry;
const readOnly = { path: "current/readonly", name: "readonly", kind: "directory" } satisfies FileWorkspaceEntry;
const entries = [file, folder, readOnly];
const source = { location, entries: [file] };
const dropRow = '[data-file-drop-path="current/folder"]';
let wrapper: VueWrapper;

async function setup(viewMode?: "list" | "grid") {
  const onDrop = vi.fn();
  const onToggleDirectory = vi.fn();
  const onOutsideDrop = vi.fn();
  let controller!: FileWorkspaceDrag;
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
  wrapper = mount(defineComponent({
    setup() {
      controller = useFileWorkspaceDrag({
        effect: (target, event, internalSource, internal) => {
          if (target.path === readOnly.path || (internal && !internalSource)) return "none";
          return internal && !event.ctrlKey ? "move" : "copy";
        },
        describeTarget: target => `Files/${target.path}`,
        onDrop
      });
      return () => h("div", [
        h(FileTree, {
          items: [{ ...location, kind: "directory", name: "current", sizeBytes: 0, updatedAtMs: 0 }],
          expandedPaths: ["current"],
          itemsByPath: {
            current: [folder, readOnly].map(item => ({ ...item, sizeBytes: 0, updatedAtMs: 0 }))
          },
          selectedPath: null,
          workspaceDrag: controller,
          dropLocation: location,
          onToggleDirectory
        }),
        h(FileEntryList, { entries, viewMode, workspaceDrag: controller, dropLocation: location }),
        h("div", { id: "outside", onDrop: onOutsideDrop }),
      ]);
    }
  }), { attachTo: document.body });
  await nextTick();
  for (const row of wrapper.findAll("[data-file-drop-path]")) {
    vi.spyOn(row.element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 80, 350, 44));
  }
  return { controller, onDrop, onToggleDirectory, onOutsideDrop };
}

function externalData() {
  const data = new DataTransfer();
  data.items.add(new File(["test"], "external.txt"));
  Object.defineProperty(data, "types", { value: ["Files"] });
  return data;
}

function pendingDirectory() {
  let finish!: (items: unknown[]) => void;
  const entry = {
    isDirectory: true, isFile: false, name: "photos",
    createReader: () => ({ readEntries: (callback: typeof finish) => { finish = callback; } })
  };
  const data = {
    types: ["Files"], dropEffect: "none", files: [],
    items: [{ kind: "file", webkitGetAsEntry: () => entry, getAsFile: () => null }]
  } as unknown as DataTransfer;
  return { data, resolve: () => finish([]) };
}

function dragEvent(type: string, dataTransfer: DataTransfer, init: DragEventInit = {}) {
  // happy-dom 没有实现 DragEvent 的坐标和 DataTransfer 参数。
  return Object.assign(new DragEvent(type, { bubbles: true, cancelable: true }), {
    clientX: 20, clientY: 100, dataTransfer, ...init
  });
}

function drag(type: string, target: Element, data: DataTransfer, init: DragEventInit = {}) {
  const event = dragEvent(type, data, init);
  target.dispatchEvent(event);
  return event;
}

function localData(controller: FileWorkspaceDrag) {
  const data = new DataTransfer();
  controller.start(source, dragEvent("dragstart", data));
  return data;
}

afterEach(() => {
  wrapper?.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shared workspace file drag", () => {
  it.each(["list", "grid"] as const)("hits a folder body and routes %s gaps and ordinary files to the current directory", async viewMode => {
    const { onDrop } = await setup(viewMode);
    const list = wrapper.get('[role="listbox"]');
    const directory = list.get(dropRow);
    const readOnlyRow = list.get('[data-file-drop-path="current/readonly"]');
    const data = externalData();
    drag("dragover", directory.element, data);
    await nextTick();
    expect(data.dropEffect).toBe("copy");
    expect(readOnlyRow.classes()).toContain("file-entry-drop-blocked");
    expect(directory.classes()).toContain("file-entry-drop-target");
    expect(document.body.querySelector(".file-workspace-drop-hint")?.textContent).toContain("上传到Files/current/folder");
    drag("dragover", directory.element, data, { clientY: 82 });
    await nextTick();
    expect(directory.classes()).not.toContain("file-entry-drop-target");
    expect(wrapper.find(".file-entry-level-target").exists()).toBe(true);
    drag("drop", directory.element, data, { clientY: 82 });
    await flushPromises();
    expect(onDrop).toHaveBeenCalledWith(location, expect.objectContaining({ type: "external", entries: [expect.objectContaining({ relativePath: "external.txt" })] }), "copy", expect.any(DragEvent));
    expect(document.body.querySelector(".file-workspace-drop-hint")).toBeNull();
    expect(readOnlyRow.classes()).not.toContain("file-entry-drop-blocked");
    drag("drop", list.get('[data-file-drop-path="current/report"]').element, externalData());
    await flushPromises();
    expect(onDrop.mock.calls[1]?.[0]).toEqual(location);
    drag("drop", directory.element, externalData(), { clientY: 0 });
    await flushPromises();
    expect(onDrop.mock.calls[2]?.[0]).toEqual({ ...location, path: folder.path });
  });

  it("blocks disabled bodies and controls without consuming outside listeners", async () => {
    const { onDrop, onOutsideDrop } = await setup();
    const list = wrapper.get('[role="listbox"]');
    const directory = list.get(dropRow);
    const data = externalData();
    drag("dragover", directory.element, data);
    const forbidden = list.get('[data-file-drop-path="current/readonly"]');
    expect(drag("dragover", forbidden.element, data).defaultPrevented).toBe(true);
    expect(data.dropEffect).toBe("none");
    await nextTick();
    expect(document.body.querySelector(".file-workspace-drop-hint")).toBeNull();
    expect(wrapper.find(".file-entry-level-target").exists()).toBe(false);
    expect(drag("drop", forbidden.element, data).defaultPrevented).toBe(true);
    expect(drag("drop", directory.get("button").element, externalData()).defaultPrevented).toBe(true);
    expect(drag("drop", list.get(".file-list-header button").element, externalData()).defaultPrevented).toBe(true);
    expect(drag("drop", wrapper.get("#outside").element, externalData()).defaultPrevented).toBe(true);
    expect(onOutsideDrop).toHaveBeenCalledOnce();
    expect(onDrop).not.toHaveBeenCalled();
    const plain = new DataTransfer();
    plain.setData("text/plain", "plain text");
    expect(drag("dragover", directory.element, plain).defaultPrevented).toBe(false);
  });

  it("targets the parent at tree gaps, rejects root blank space, and expands only valid directories", async () => {
    vi.useFakeTimers();
    const { onDrop, onToggleDirectory } = await setup();
    const tree = wrapper.findAllComponents(FileTree)[0]!;
    const nested = tree.findAllComponents(FileTree)[0]!;
    const folderHeader = tree.get('[data-file-tree-drop-path="current/folder"] > .tree-shell-header');
    const readOnlyHeader = tree.get('[data-file-tree-drop-path="current/readonly"] > .tree-shell-header');
    const data = externalData();
    drag("dragover", readOnlyHeader.element, data);
    vi.advanceTimersByTime(700);
    expect(data.dropEffect).toBe("none");
    expect(onToggleDirectory).not.toHaveBeenCalled();
    drag("dragover", folderHeader.element, data);
    vi.advanceTimersByTime(649);
    expect(onToggleDirectory).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onToggleDirectory).toHaveBeenCalledWith(folder.path);
    drag("dragover", nested.element, data);
    await nextTick();
    expect(tree.get('[data-file-tree-drop-path="current"]').classes()).toContain("file-tree-drop-target");
    drag("drop", nested.element, data);
    await flushPromises();
    expect(onDrop.mock.calls[0]?.[0]).toEqual(location);
    drag("drop", tree.element, externalData());
    await flushPromises();
    expect(onDrop).toHaveBeenCalledOnce();
  });

  it("uses drop-time modifiers and rejects a custom payload that differs from the local source", async () => {
    const { controller, onDrop } = await setup();
    const directory = wrapper.get(dropRow);
    const data = localData(controller);
    drag("dragover", directory.element, data);
    expect(data.dropEffect).toBe("move");
    drag("dragover", directory.element, data, { ctrlKey: true });
    expect(data.dropEffect).toBe("copy");
    drag("drop", directory.element, data, { ctrlKey: false });
    await flushPromises();
    expect(onDrop).toHaveBeenCalledWith({ ...location, path: folder.path }, { type: "internal", source }, "move", expect.any(DragEvent));
    const mismatched = localData(controller);
    mismatched.setData(FILE_WORKSPACE_DRAG_TYPE, JSON.stringify({ ...source, entries: [folder] }));
    drag("drop", directory.element, mismatched);
    await flushPromises();
    expect(mismatched.dropEffect).toBe("none");
    expect(onDrop).toHaveBeenCalledOnce();
  });

  it("scrolls near an edge, updates the hit after scrolling, and stops when the drag ends", async () => {
    vi.useFakeTimers();
    await setup();
    const list = wrapper.get<HTMLElement>('[role="listbox"]').element;
    const forbidden = wrapper.get('[data-file-drop-path="current/readonly"]').element;
    list.style.overflowY = "auto";
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 400));
    const fromPoint = vi.spyOn(document, "elementFromPoint").mockReturnValue(forbidden);
    const data = externalData();
    drag("dragover", list, data, { clientY: 395 });
    expect(data.dropEffect).toBe("copy");
    vi.advanceTimersByTime(17);
    await nextTick();
    expect(list.scrollTop).toBeGreaterThan(0);
    expect(fromPoint).toHaveBeenCalledWith(20, 395);
    expect(document.body.querySelector(".file-workspace-drop-hint")).toBeNull();
    drag("dragend", list, data);
    const top = list.scrollTop;
    vi.advanceTimersByTime(100);
    expect(list.scrollTop).toBe(top);
  });

  it("finishes accepted directory reads independently of later drags and discards explicitly cancelled reads", async () => {
    const { controller, onDrop } = await setup();
    const folderRow = wrapper.get(dropRow).element;
    const first = pendingDirectory();
    drag("drop", folderRow, first.data);
    drag("dragend", folderRow, first.data);
    first.resolve();
    await flushPromises();
    expect(onDrop).toHaveBeenCalledWith({ ...location, path: folder.path }, {
      type: "external", entries: [{ relativePath: "photos", kind: "directory" }]
    }, "copy", expect.any(DragEvent));

    const late = pendingDirectory();
    drag("drop", folderRow, late.data);
    const next = localData(controller);
    drag("dragenter", folderRow, next);
    late.resolve();
    await flushPromises();
    expect(onDrop).toHaveBeenCalledTimes(2);
    expect(next.dropEffect).toBe("move");
    expect(controller.isActive()).toBe(true);
    drag("drop", folderRow, next);
    await flushPromises();
    expect(onDrop.mock.calls[2]?.[1]).toEqual({ type: "internal", source });

    const cancelled = pendingDirectory();
    drag("drop", folderRow, cancelled.data);
    controller.cancel();
    cancelled.resolve();
    await flushPromises();
    expect(onDrop).toHaveBeenCalledTimes(3);
  });

  it("clears feedback on viewport departure, Escape, and drag end", async () => {
    const { controller, onDrop } = await setup();
    const directory = wrapper.get(dropRow);
    const data = externalData();
    drag("dragenter", directory.element, data);
    await nextTick();
    expect(controller.isActive()).toBe(true);
    drag("dragleave", directory.element, data, { clientX: -1 });
    await nextTick();
    expect(document.body.querySelector(".file-workspace-drop-hint")).toBeNull();
    drag("dragenter", directory.element, data);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    drag("dragover", directory.element, data);
    expect(data.dropEffect).toBe("none");
    drag("drop", directory.element, data);
    await flushPromises();
    expect(onDrop).not.toHaveBeenCalled();
    const fresh = externalData();
    drag("dragenter", directory.element, fresh);
    expect(fresh.dropEffect).toBe("copy");
    drag("dragend", directory.element, fresh);
    expect(controller.isActive()).toBe(false);
  });
});
