import { deepJsonEqual } from "./differences.js";
import { renameSchemaReferences } from "./secrets.js";
import {
  isPlainObject,
  resolveObjectFields,
  resolveObjectVariantKey,
  resolveSchemaBranch,
  schemaAtPath,
  valueAtPath,
} from "./traversal.js";
import type {
  SchemaMeta,
  SettingsEdit,
  SettingsRename,
  SettingsSnapshotBase,
  SettingsStructure,
} from "./types.js";

export const cloneJson = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);

export const isWithinPath = (
  path: readonly string[],
  parent: readonly string[],
) => parent.every((part, i) => path[i] === part);

const pathKey = (path: readonly string[]) => JSON.stringify(path);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isForbiddenKey(key: string): boolean {
  return !key || FORBIDDEN_KEYS.has(key);
}

function parseArrayIndex(key: string): number | undefined {
  if (!/^(0|[1-9]\d*)$/.test(key)) return undefined;
  const index = Number(key);
  return Number.isSafeInteger(index) ? index : undefined;
}

function setOwnProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
) {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function settingBranch(schema: SchemaMeta, value: unknown): SchemaMeta {
  if (schema.kind !== "union") return schema;
  const resolved = resolveSchemaBranch(schema, value);
  return resolved === schema ? (schema.options?.[0] ?? schema) : resolved;
}

export function assignPathValue(
  root: Record<string, unknown>,
  path: readonly string[],
  value: unknown,
  remove = false,
) {
  if (!path.length || path.some(isForbiddenKey)) return;
  let parent: Record<string, unknown> | unknown[] = root;
  for (const key of path.slice(0, -1)) {
    if (Array.isArray(parent)) {
      const index = parseArrayIndex(key);
      if (index === undefined) return;
      const existing = parent[index];
      if (!existing || typeof existing !== "object") {
        if (remove) return;
        parent[index] = {};
      }
      parent = parent[index] as Record<string, unknown> | unknown[];
      continue;
    }
    const existing = Object.hasOwn(parent, key) ? parent[key] : undefined;
    if (!existing || typeof existing !== "object") {
      if (remove) return;
      setOwnProperty(parent, key, {});
    }
    parent = parent[key] as Record<string, unknown> | unknown[];
  }
  const leaf = path.at(-1)!;
  if (Array.isArray(parent)) {
    const index = parseArrayIndex(leaf);
    if (index === undefined) return;
    if (remove) {
      if (index < parent.length) parent.splice(index, 1);
    } else {
      parent[index] = value;
    }
    return;
  }
  if (remove) delete parent[leaf];
  else setOwnProperty(parent, leaf, value);
}

/** 写时复制的路径更新，只克隆路径沿线容器，避免整棵配置树深拷贝。 */
export function patchPathImmutable(
  root: Record<string, unknown>,
  path: readonly string[],
  value: unknown,
  remove = false,
): Record<string, unknown> {
  if (!path.length || path.some(isForbiddenKey)) return root;
  const step = (current: unknown, depth: number): unknown => {
    const key = path[depth]!;
    if (depth === path.length - 1) {
      if (Array.isArray(current)) {
        const index = parseArrayIndex(key);
        if (index === undefined) return current;
        if (remove) {
          if (index >= current.length) return current;
          const next = [...current];
          next.splice(index, 1);
          return next;
        }
        const next = [...current];
        next[index] = value;
        return next;
      }
      const next = isPlainObject(current) ? { ...current } : {};
      if (remove) {
        if (!Object.hasOwn(next, key)) return isPlainObject(current) ? current : next;
        delete next[key];
      } else {
        setOwnProperty(next, key, value);
      }
      return next;
    }
    if (Array.isArray(current)) {
      const index = parseArrayIndex(key);
      if (index === undefined) return current;
      const existing = current[index];
      if (remove && (!existing || typeof existing !== "object")) return current;
      const updated = step(existing, depth + 1);
      if (updated === existing) return current;
      const next = [...current];
      next[index] = updated;
      return next;
    }
    const base = isPlainObject(current) ? current : undefined;
    const existing = base && Object.hasOwn(base, key) ? base[key] : undefined;
    if (remove && (!existing || typeof existing !== "object")) {
      return current;
    }
    const updated = step(existing, depth + 1);
    if (base && updated === existing) return current;
    const next = { ...(base ?? {}) };
    setOwnProperty(next, key, updated);
    return next;
  };
  return step(root, 0) as Record<string, unknown>;
}

function moveRenamePath(path: string[], rename: SettingsRename) {
  return isWithinPath(path, rename.path)
    ? [
        ...rename.path.slice(0, -1),
        rename.name,
        ...path.slice(rename.path.length),
      ]
    : path;
}

export function targetExistsInSnapshot(
  edit: SettingsEdit,
  snapshot: SettingsSnapshotBase,
  root = snapshot.effective,
) {
  for (let i = 1; i < edit.path.length; i++) {
    const parent = edit.path.slice(0, i - 1);
    const entry = edit.path.slice(0, i);
    if (
      ["record", "array"].includes(
        schemaAtPath(snapshot.schema, root, parent)?.kind ?? "",
      ) &&
      valueAtPath(root, entry) === undefined
    ) {
      return false;
    }
  }
  const parent = schemaAtPath(snapshot.schema, root, edit.path.slice(0, -1));
  const source = parent?.recordOverrides;
  if (source) {
    const entries = (snapshot as unknown as Record<string, unknown>)[source];
    return (
      edit.type === "reset" ||
      (Array.isArray(entries) &&
        entries.some(
          (option) =>
            isPlainObject(option) && option.key === edit.path.at(-1),
        ))
    );
  }
  if (edit.type === "set" && parent?.kind === "record") {
    return edit.entry === "create"
      ? valueAtPath(root, edit.path) === undefined
      : valueAtPath(root, edit.path) !== undefined;
  }
  return !!schemaAtPath(snapshot.schema, root, edit.path);
}

export function relocateEdit(
  edit: SettingsEdit,
  rename: SettingsRename,
  snapshot: SettingsSnapshotBase,
) {
  if (edit.type === "set") {
    const target = rename.path.slice(0, -1);
    const oldName = rename.path.at(-1)!;
    const root = cloneJson(snapshot.effective);
    assignPathValue(root, edit.path, cloneJson(edit.value));
    const node = schemaAtPath(snapshot.schema, root, edit.path);
    if (node) {
      edit.value = renameSchemaReferences(
        node,
        cloneJson(edit.value),
        target,
        oldName,
        rename.name,
      );
    }
  }
  edit.path = moveRenamePath(edit.path, rename);
}

/** 迁移比较基线，保证同一外部命令中其余字段仍按实际变化检测冲突。 */
export function relocateSnapshot(
  snapshot: SettingsSnapshotBase,
  rename: SettingsRename,
) {
  const target = rename.path.slice(0, -1);
  const oldName = rename.path.at(-1)!;
  for (const key of ["overrides", "effective"] as const) {
    const root = snapshot[key];
    const value = valueAtPath(root, rename.path);
    if (value !== undefined) {
      assignPathValue(root, rename.path, undefined, true);
      assignPathValue(root, [...target, rename.name], value);
    }
    snapshot[key] = renameSchemaReferences(
      snapshot.schema,
      root,
      target,
      oldName,
      rename.name,
    ) as Record<string, unknown>;
  }
  snapshot.secrets = Object.fromEntries(
    Object.entries(snapshot.secrets).map(([key, value]) => [
      pathKey(moveRenamePath(JSON.parse(key) as string[], rename)),
      value,
    ]),
  );
}

/** undefined 表示原条目已经不存在，或无法再证明它的身份。 */
export function mapSettingPath(
  path: string[],
  change: SettingsStructure,
): string[] | undefined {
  if (!isWithinPath(path, change.path)) return path;
  if (change.type === "rename") return moveRenamePath(path, change);
  if (change.type !== "removeTarget" && path.length === change.path.length)
    return path;
  if (change.type === "invalidate" || change.type === "removeTarget")
    return undefined;
  if (change.operation === "append") return path;
  const offset = change.path.length;
  const index = Number(path[offset]);
  if (change.operation === "remove") {
    if (index === change.index) return undefined;
    if (index > change.index) {
      return [...change.path, String(index - 1), ...path.slice(offset + 1)];
    }
  } else {
    const { from, to } = change;
    const mapped =
      index === from
        ? to
        : from < index && index <= to
          ? index - 1
          : to <= index && index < from
            ? index + 1
            : index;
    if (mapped !== index) {
      return [...change.path, String(mapped), ...path.slice(offset + 1)];
    }
  }
  return path;
}

/** 快照无法提供条目的稳定身份。只保留仍能判定为同一目标的地址。 */
export function untrackedStructure(
  schema: SchemaMeta,
  before: unknown,
  after: unknown,
  path: string[] = [],
  writePaths?: string[][],
): SettingsStructure[] {
  const branch = settingBranch(schema, before);
  if (branch !== settingBranch(schema, after)) {
    return [{ type: "invalidate", path }];
  }
  if (branch.kind === "array") {
    if (deepJsonEqual(before, after)) return [];
    const item = branch.item;
    const granular = writePaths?.every(
      (write) =>
        !isWithinPath(path, write) &&
        !(write.length === path.length + 1 && isWithinPath(write, path)),
    );
    if (
      granular &&
      item &&
      Array.isArray(before) &&
      Array.isArray(after) &&
      before.length === after.length
    ) {
      return before.flatMap((value, index) =>
        untrackedStructure(
          item,
          value,
          after[index],
          [...path, String(index)],
          writePaths,
        ),
      );
    }
    return [{ type: "invalidate", path }];
  }
  if (
    branch.kind === "object" &&
    branch.variantBy &&
    resolveObjectVariantKey(branch, before) !==
      resolveObjectVariantKey(branch, after)
  ) {
    return [{ type: "invalidate", path }];
  }
  if (branch.kind !== "record" && branch.kind !== "object") return [];
  const old = (before ?? {}) as Record<string, unknown>;
  const next = (after ?? {}) as Record<string, unknown>;
  const objectFields =
    branch.kind === "object" ? resolveObjectFields(branch, after) : undefined;
  return Object.keys(old).flatMap((key) => {
    const childPath = [...path, key];
    if (
      branch.kind === "record" &&
      !branch.recordOverrides &&
      !Object.hasOwn(next, key)
    ) {
      return [{ type: "removeTarget", path: childPath }];
    }
    const child = branch.recordValue ?? objectFields?.[key]?.schema;
    return child
      ? untrackedStructure(child, old[key], next[key], childPath, writePaths)
      : [];
  });
}

export function relocateArraySnapshot(
  snapshot: SettingsSnapshotBase,
  change: Extract<SettingsStructure, { type: "array" }>,
) {
  if (change.operation === "append") return;
  for (const items of new Set([
    valueAtPath(snapshot.effective, change.path),
    valueAtPath(snapshot.overrides, change.path),
  ])) {
    if (!Array.isArray(items)) continue;
    if (change.operation === "remove") items.splice(change.index, 1);
    else items.splice(change.to, 0, ...items.splice(change.from, 1));
  }
  snapshot.secrets = Object.fromEntries(
    Object.entries(snapshot.secrets).flatMap(([key, value]) => {
      const path = mapSettingPath(JSON.parse(key) as string[], change);
      return path ? [[pathKey(path), value]] : [];
    }),
  );
}
