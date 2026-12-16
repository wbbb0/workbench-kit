import {
  assignPathValue,
  cloneJson,
  deepJsonEqual,
  isPlainObject,
  isWithinPath,
  mapSettingPath,
  patchPathImmutable,
  relocateArraySnapshot,
  relocateEdit,
  relocateSnapshot,
  schemaAtPath,
  targetExistsInSnapshot,
  untrackedStructure,
  valueAtPath,
  type SchemaMeta,
  type SettingsCommand,
  type SettingsDifference,
  type SettingsEdit,
  type SettingsSnapshotBase,
  type SettingsSnapshotUpdate,
  type SettingsStructure,
  type SettingsTransition,
} from "@workbench-kit/schema";
import { computed, reactive, type ComputedRef } from "vue";
import { settingKey } from "./settingsPages.js";

export interface SettingsDraftBuffer {
  edit: SettingsEdit;
  version: number;
  /** 未确认的秘密输入不参与自动保存，但使用同一版本与消费规则。 */
  ready: boolean;
  conflict: false | "value" | "target";
  consumed?: boolean;
  orphaned?: boolean;
  applied?: { observation: number; changes: SettingsStructure[] };
}

export type SettingsTransportSnapshot<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
> = TSnapshot | SettingsSnapshotUpdate<TSnapshot["schema"]>;

export interface SettingsDraftResult<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
> {
  transition?: SettingsTransition;
  settings: SettingsTransportSnapshot<TSnapshot>;
  scopeKey: string;
  cursor: string;
}

export type SettingsDraftDelta =
  | { type: "reset"; reason?: string }
  | {
      type: "settings.patch";
      commandId: string;
      renames?: Extract<SettingsStructure, { type: "rename" }>[];
      structures?: SettingsStructure[];
      writePaths?: string[][];
      baseRevision: string;
      revision: string;
      changes: { path: string[]; value?: unknown; remove?: boolean }[];
    };

export interface SettingsDraftDeltaEnvelope {
  scopeKey: string;
  cursor: string;
  delta: SettingsDraftDelta;
}

export interface SettingsDraftTransport<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
> {
  load: () => Promise<SettingsDraftResult<TSnapshot>>;
  patch: (
    command: SettingsCommand,
    edits: SettingsEdit[],
  ) => Promise<SettingsDraftResult<TSnapshot>>;
  confirm: (command: SettingsCommand) => Promise<SettingsDraftResult<TSnapshot>>;
  cancel: (command: SettingsCommand) => Promise<SettingsDraftResult<TSnapshot>>;
  subscribe?: (
    scopeKey: string,
    cursor: string,
    onDelta: (envelope: SettingsDraftDeltaEnvelope) => void,
  ) => () => void;
  compareCursors?: (current: string, incoming: string) => number | undefined;
  createCommandId?: () => string;
  isClientError?: (error: unknown) => { status?: number } | undefined;
}

export interface SettingsDraftStateOptions<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
> {
  transport: SettingsDraftTransport<TSnapshot>;
  /** 连续文本/数值输入防抖时间（毫秒），默认 250ms；离散控件使用 0ms。 */
  debounceMs?: number;
  /** 宿主扩展：根据前后台快照的外部目录变化补充结构变更（如外部技能被移除）。 */
  deriveExternalStructures?: (
    previous: TSnapshot,
    next: TSnapshot,
  ) => SettingsStructure[];
}

interface CommandBatch {
  id: string;
  revision: string;
  type: "patch" | "confirm" | "cancel";
  boundary: number;
  buffers: SettingsDraftBuffer[];
  edits: SettingsEdit[];
  explicit: boolean;
}

export interface SettingsDraftStateData<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
> {
  snapshot: TSnapshot | undefined;
  loading: boolean;
  /** 任意命令（含后台自动保存草稿）正在执行时为 true。 */
  saving: boolean;
  /** 用户显式提交/取消/冲突解决/结构修改进行中；用于避免后台草稿同步时锁定保存按钮。 */
  committing: boolean;
  error: string;
  buffers: Map<string, SettingsDraftBuffer>;
}

export interface MergedDraftDifference extends SettingsDifference {
  pending?: boolean;
}

function defaultCommandId() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isDiscreteEditSchema(schema: SchemaMeta | undefined): boolean {
  if (!schema) return false;
  if (
    [
      "boolean",
      "enum",
      "enum-set",
      "literal",
      "object",
      "record",
      "array",
      "union",
    ].includes(schema.kind)
  ) {
    return true;
  }
  return (
    schema.kind === "string" &&
    (!!schema.reference ||
      !!schema.dynamicRef ||
      schema.format === "date" ||
      schema.format === "time")
  );
}

/** 通用版本化配置草稿状态控制器：负责本地缓冲、路径迁移、并发冲突与服务端增量同步。 */
export function createSettingsDraftState<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
>(options: SettingsDraftStateOptions<TSnapshot>) {
  const debounceMs = options.debounceMs ?? 250;
  const compareCursors =
    options.transport.compareCursors ??
    ((current: string, incoming: string) =>
      current === incoming ? 0 : undefined);
  const nextCommandId =
    options.transport.createCommandId ?? defaultCommandId;

  const data = reactive({
    snapshot: undefined as TSnapshot | undefined,
    loading: false,
    saving: false,
    committing: false,
    error: "",
    buffers: new Map<string, SettingsDraftBuffer>(),
  }) as SettingsDraftStateData<TSnapshot>;

  let cursor = "";
  let scope = "";
  let visible = false;
  let generation = 0;
  let editVersion = 0;
  let observation = 0;
  let release: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: CommandBatch | undefined;
  let tail = Promise.resolve();
  let scheduled = 0;
  let committingScheduled = 0;
  const selections = new Set<SettingsDraftBuffer[]>();
  const relocatedCommands = new Set<string>();
  const structureListeners = new Set<
    (changes: SettingsStructure[], own: boolean) => void
  >();

  const bufferKey = (buffer: SettingsDraftBuffer) =>
    buffer.orphaned
      ? "removed:" + buffer.version
      : settingKey(buffer.edit.path);

  const dirty = computed(() => data.buffers.size > 0);
  const conflict = computed(() =>
    [...data.buffers.values()].some((buffer) => !!buffer.conflict),
  );
  const structuralConflicts = computed(() =>
    [...data.buffers.values()].filter(
      (buffer) => buffer.conflict === "target",
    ),
  );

  function overlay(root: Record<string, unknown>): Record<string, unknown> {
    let next = root;
    for (const { edit, conflict: bufConflict } of data.buffers.values()) {
      if (bufConflict === "target") continue;
      if (edit.type === "set") {
        next = patchPathImmutable(next, edit.path, cloneJson(edit.value));
      } else if (edit.type === "reset") {
        next = patchPathImmutable(next, edit.path, undefined, true);
      }
    }
    return next;
  }

  const overrides: ComputedRef<Record<string, unknown>> = computed(() =>
    overlay((data.snapshot?.overrides ?? {}) as Record<string, unknown>),
  );
  const values: ComputedRef<Record<string, unknown>> = computed(() =>
    overlay((data.snapshot?.effective ?? {}) as Record<string, unknown>),
  );
  const secretInputs = computed(() =>
    Object.fromEntries(
      [...data.buffers].flatMap(([key, { edit, orphaned }]) =>
        !orphaned && edit.type === "secret" && edit.action === "set"
          ? [[key, edit.value ?? ""]]
          : [],
      ),
    ),
  );

  const mergedDifferences = computed<MergedDraftDifference[]>(() => {
    const map = new Map<string, MergedDraftDifference>();
    for (const diff of data.snapshot?.differences ?? []) {
      map.set(settingKey(diff.path), diff);
    }
    for (const buffer of data.buffers.values()) {
      if (buffer.orphaned) continue;
      const bufPath = buffer.edit.path;
      const bufKey = settingKey(bufPath);
      const existing = map.get(bufKey);

      for (const [entryKey, entry] of map) {
        if (isWithinPath(entry.path, bufPath)) {
          map.delete(entryKey);
        }
      }

      const ancestorEntry = [...map.entries()].find(
        ([, entry]) =>
          entry.path.length < bufPath.length && isWithinPath(bufPath, entry.path),
      );
      if (ancestorEntry) {
        const [ancestorKey, ancestorDiff] = ancestorEntry;
        const tail = bufPath.slice(ancestorDiff.path.length);
        const baseAfter = isPlainObject(ancestorDiff.after)
          ? ancestorDiff.after
          : {};
        const nextAfter =
          buffer.edit.type === "set"
            ? patchPathImmutable(baseAfter, tail, buffer.edit.value)
            : buffer.edit.type === "reset"
              ? patchPathImmutable(baseAfter, tail, undefined, true)
              : buffer.edit.type === "secret"
                ? patchPathImmutable(
                    baseAfter,
                    tail,
                    buffer.edit.action === "clear" ? undefined : "已输入（待提交）",
                    buffer.edit.action === "clear",
                  )
                : baseAfter;
        map.set(ancestorKey, {
          ...ancestorDiff,
          after: nextAfter,
          pending: true,
        });
        continue;
      }

      if (buffer.edit.type === "set") {
        map.set(bufKey, {
          path: bufPath,
          ...(existing?.before !== undefined ? { before: existing.before } : {}),
          after: buffer.edit.value,
          pending: true,
        });
      } else if (buffer.edit.type === "reset") {
        map.set(bufKey, {
          path: bufPath,
          ...(existing?.before !== undefined ? { before: existing.before } : {}),
          pending: true,
        });
      } else if (buffer.edit.type === "secret") {
        map.set(bufKey, {
          path: bufPath,
          ...(existing?.before !== undefined ? { before: existing.before } : {}),
          after:
            buffer.edit.action === "clear" ? "未设置" : "已输入（待提交）",
          secret: true,
          pending: true,
        });
      }
    }
    return [...map.values()];
  });

  function allBuffers() {
    return new Set([
      ...data.buffers.values(),
      ...[...selections].flat(),
      ...(pending?.buffers ?? []),
    ]);
  }

  function relocate(changes: SettingsStructure[]) {
    for (const change of changes) {
      const previous = data.snapshot;
      for (const buffer of allBuffers()) {
        if (buffer.orphaned || buffer.consumed) continue;
        const staleArrayOperation =
          buffer.edit.type === "array" &&
          change.type === "array" &&
          deepJsonEqual(buffer.edit.path, change.path);
        const staleVariant =
          change.type === "invalidate" &&
          deepJsonEqual(buffer.edit.path, change.path);
        const nextPath =
          staleArrayOperation || staleVariant
            ? undefined
            : mapSettingPath(buffer.edit.path, change);
        if (!nextPath) {
          buffer.orphaned = true;
          buffer.conflict = "target";
        } else if (change.type === "rename" && previous) {
          relocateEdit(buffer.edit, change, previous);
        } else {
          buffer.edit.path = nextPath;
        }
      }
      if (previous && change.type === "rename") {
        relocateSnapshot(previous, change);
      }
      if (previous && change.type === "array") {
        relocateArraySnapshot(previous, change);
      }
    }
    const moved = [...data.buffers.values()];
    data.buffers.clear();
    for (const buffer of moved) {
      const key = bufferKey(buffer);
      const old = data.buffers.get(key);
      if (!old || old.version < buffer.version) data.buffers.set(key, buffer);
    }
  }

  function accept(
    incoming: SettingsTransportSnapshot<TSnapshot>,
    nextCursor: string,
    ownChange = false,
    structures: SettingsStructure[] = [],
    command?: string,
    checkUntrackedStructure = !ownChange,
    writePaths?: string[][],
  ) {
    const previous = data.snapshot as TSnapshot | undefined;
    const next = (
      incoming.schema
        ? incoming
        : { ...incoming, schema: previous?.schema }
    ) as TSnapshot;

    const fresh = !command || !relocatedCommands.has(command);
    const changes = fresh ? [...structures] : [];
    if (command && fresh && structures.length) {
      relocatedCommands.add(command);
      if (relocatedCommands.size > 250) {
        relocatedCommands.delete(relocatedCommands.values().next().value!);
      }
    }
    if (previous && checkUntrackedStructure && fresh) {
      const ambiguous = untrackedStructure(
        previous.schema,
        previous.effective,
        next.effective,
        [],
        writePaths,
      ).filter(
        ({ path }) =>
          !changes.some(
            (change) =>
              isWithinPath(path, change.path) ||
              (change.type === "rename" &&
                isWithinPath(path, [
                  ...change.path.slice(0, -1),
                  change.name,
                ])),
          ),
      );
      changes.push(...ambiguous);
    }
    if (previous && options.deriveExternalStructures) {
      changes.push(...options.deriveExternalStructures(previous, next));
    }
    if (changes.length) {
      for (const listener of structureListeners) listener(changes, ownChange);
      relocate(changes);
    }
    let projected = next.effective as Record<string, unknown>;
    for (const [key, buffer] of data.buffers) {
      if (buffer.orphaned || !targetExistsInSnapshot(buffer.edit, next, projected)) {
        buffer.conflict = "target";
      } else if (buffer.conflict === "target") {
        buffer.conflict = "value";
      } else if (
        previous &&
        !ownChange &&
        (!deepJsonEqual(
          valueAtPath(previous.overrides, buffer.edit.path),
          valueAtPath(next.overrides, buffer.edit.path),
        ) ||
          previous.secrets[key] !== next.secrets[key])
      ) {
        buffer.conflict = "value";
      }
      if (buffer.conflict !== "target" && buffer.edit.type === "set") {
        projected = patchPathImmutable(
          projected,
          buffer.edit.path,
          cloneJson(buffer.edit.value),
        );
      }
    }
    data.snapshot = next;
    cursor = nextCursor;
    observation += 1;
    if (ownChange && pending && pending.id === command) {
      for (const buffer of pending.buffers) {
        if (changes.length) buffer.applied = { observation, changes };
        else if (buffer.applied?.observation === observation - 1) {
          buffer.applied.observation = observation;
        }
      }
    }
  }

  function acceptsResult(
    result: SettingsDraftResult<TSnapshot>,
    observed: number,
  ) {
    const order = cursor ? compareCursors(cursor, result.cursor) : 1;
    return (
      !data.snapshot ||
      (order !== undefined && order > 0) ||
      (order === 0 && observed === observation) ||
      (order === undefined && observed === observation)
    );
  }

  function subscribe() {
    release?.();
    release = undefined;
    if (visible && scope && cursor && options.transport.subscribe) {
      release = options.transport.subscribe(scope, cursor, receive);
    }
  }

  function receive(event: SettingsDraftDeltaEnvelope) {
    if (event.delta.type === "reset") {
      void load();
      return;
    }
    const delta = event.delta;
    if (delta.type !== "settings.patch" || !data.snapshot) return;
    const order = compareCursors(cursor, event.cursor);
    if (order !== undefined && order <= 0) return;
    const structures = delta.structures ?? delta.renames ?? [];
    if (
      delta.revision === data.snapshot.revision &&
      (delta.baseRevision !== delta.revision || !structures.length)
    ) {
      cursor = event.cursor;
      return;
    }
    if (delta.baseRevision !== data.snapshot.revision) {
      void load();
      return;
    }
    const ownChange = pending?.id === delta.commandId;
    if (ownChange) acknowledge(pending!);
    const { schema: staticSchema, ...restSnapshot } = data.snapshot;
    const next = cloneJson(restSnapshot) as Record<string, unknown>;
    for (const change of delta.changes) {
      assignPathValue(next, change.path, change.value, change.remove);
    }
    accept(
      { ...next, schema: staticSchema } as unknown as TSnapshot,
      event.cursor,
      ownChange,
      structures,
      delta.commandId,
      !ownChange || pending?.type === "cancel",
      delta.writePaths,
    );
  }

  async function load() {
    const current = ++generation;
    const observed = observation;
    data.loading = true;
    try {
      const result = await options.transport.load();
      if (current !== generation) return;
      scope = result.scopeKey;
      const order = cursor ? compareCursors(cursor, result.cursor) : 1;
      if (
        !data.snapshot ||
        order === undefined ||
        order > 0 ||
        (order === 0 && observed === observation)
      ) {
        accept(result.settings, result.cursor);
      }
      data.error = "";
      subscribe();
    } catch (error) {
      if (current === generation) data.error = String(error);
    } finally {
      if (current === generation) data.loading = false;
    }
  }

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = undefined;
  }

  function scheduleSave(delayMs = debounceMs) {
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      void save();
    }, delayMs);
  }

  function put(edit: SettingsEdit, ready: boolean, immediate = false) {
    const key = settingKey(edit.path);
    const old = data.buffers.get(key);
    const snapshot = data.snapshot;
    const parent =
      snapshot &&
      schemaAtPath(snapshot.schema, values.value, edit.path.slice(0, -1));
    if (
      edit.type === "set" &&
      snapshot &&
      parent?.kind === "record" &&
      !parent.recordOverrides
    ) {
      edit = {
        ...edit,
        entry:
          edit.entry ??
          (old?.edit.type === "set" ? old.edit.entry : undefined) ??
          (valueAtPath(snapshot.effective, edit.path) === undefined
            ? "create"
            : "replace"),
      };
    }
    if (edit.type === "set" || edit.type === "reset") {
      for (const [other, buffer] of data.buffers) {
        if (other !== key && isWithinPath(buffer.edit.path, edit.path)) {
          data.buffers.delete(other);
        }
      }
    }
    data.buffers.set(key, {
      edit: cloneJson(edit),
      version: ++editVersion,
      ready,
      conflict: old?.conflict ?? false,
    });
    data.error = "";
    if (ready) scheduleSave(immediate ? 0 : debounceMs);
  }

  function secretInput(path: string[], value: string) {
    put({ type: "secret", path, action: "set", value }, false);
  }

  function queue(edit: SettingsEdit, queueOptions?: { immediate?: boolean }) {
    if (edit.type === "rename" || edit.type === "array") {
      void applyStructure(edit);
      return;
    }
    const targetSchema =
      edit.type === "reset"
        ? undefined
        : data.snapshot && schemaAtPath(data.snapshot.schema, values.value, edit.path);
    const immediate =
      queueOptions?.immediate ??
      (edit.type === "reset" || isDiscreteEditSchema(targetSchema));
    put(edit, true, immediate);
  }

  function edit(
    path: string[],
    value: unknown,
    editOptions?: { immediate?: boolean },
  ) {
    const schema =
      data.snapshot && schemaAtPath(data.snapshot.schema, values.value, path);
    if (
      schema?.kind === "number" &&
      typeof value === "string" &&
      value.trim() &&
      Number.isFinite(Number(value))
    ) {
      value = Number(value);
    }
    queue({ type: "set", path, value }, editOptions);
  }

  function consume(buffers: SettingsDraftBuffer[]) {
    for (const buffer of buffers) {
      buffer.consumed = true;
      const key = bufferKey(buffer);
      if (data.buffers.get(key)?.version === buffer.version) {
        data.buffers.delete(key);
      }
    }
  }

  function acknowledge(batch: CommandBatch) {
    for (const created of batch.buffers) {
      if (created.edit.type !== "set" || created.edit.entry !== "create") {
        continue;
      }
      for (const buffer of allBuffers()) {
        if (
          buffer.version > created.version &&
          buffer.edit.type === "set" &&
          buffer.edit.entry === "create" &&
          deepJsonEqual(buffer.edit.path, created.edit.path)
        ) {
          buffer.edit.entry = "replace";
        }
      }
    }
    consume(batch.buffers);
  }

  async function attempt(): Promise<boolean> {
    if (!pending) return true;
    const batch = pending;
    const observed = observation;
    try {
      const command: SettingsCommand = {
        commandId: batch.id,
        expectedRevision: batch.revision,
      };
      const result =
        batch.type === "patch"
          ? await options.transport.patch(command, batch.edits)
          : batch.type === "confirm"
            ? await options.transport.confirm(command)
            : await options.transport.cancel(command);
      const current = acceptsResult(result, observed);
      const ownChange =
        result.transition?.baseRevision === batch.revision &&
        result.transition.revision === result.settings.revision;
      acknowledge(batch);
      if (current) {
        accept(
          result.settings,
          result.cursor,
          ownChange,
          result.transition?.structures ?? result.transition?.renames ?? [],
          batch.id,
          !ownChange || batch.type === "cancel",
          ownChange ? result.transition?.writePaths : undefined,
        );
      }
      pending = undefined;
      data.error = "";
      return true;
    } catch (error) {
      data.error = String(error);
      const clientError = options.transport.isClientError?.(error);
      if (
        clientError?.status !== undefined &&
        clientError.status >= 400 &&
        clientError.status < 500
      ) {
        pending = undefined;
        if (clientError.status === 409) {
          for (const buffer of data.buffers.values()) buffer.conflict = "value";
          await load();
          data.error = String(error);
        }
      }
      return false;
    }
  }

  function dispatch<T>(
    buffers: SettingsDraftBuffer[],
    work: (resumed?: CommandBatch) => Promise<T>,
    failed: T,
    explicit = false,
  ): Promise<T> {
    selections.add(buffers);
    scheduled += 1;
    data.saving = true;
    if (explicit) {
      committingScheduled += 1;
      data.committing = true;
    }
    const job = tail
      .then(async () => {
        const resumed = pending;
        if (!(await attempt())) return failed;
        return work(resumed);
      })
      .finally(() => {
        selections.delete(buffers);
        scheduled -= 1;
        data.saving = scheduled > 0;
        if (explicit) {
          committingScheduled -= 1;
          data.committing = committingScheduled > 0;
        }
      });
    tail = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  }

  async function send(
    type: CommandBatch["type"],
    buffers: SettingsDraftBuffer[],
    boundary = editVersion,
    explicit = false,
  ) {
    if (!data.snapshot) return false;
    pending = {
      id: nextCommandId(),
      revision: data.snapshot.revision,
      type,
      boundary,
      buffers,
      edits: buffers.map((buffer) => cloneJson(buffer.edit)),
      explicit,
    };
    return attempt();
  }

  async function flush(buffers: SettingsDraftBuffer[], explicit = false) {
    const active = buffers.filter((buffer) => !buffer.consumed);
    if (!active.length) return true;
    if (!data.snapshot) return false;
    let projected = data.snapshot.effective as Record<string, unknown>;
    for (const buffer of active) {
      if (
        buffer.orphaned ||
        !targetExistsInSnapshot(buffer.edit, data.snapshot, projected)
      ) {
        buffer.conflict = "target";
      }
      if (buffer.conflict !== "target" && buffer.edit.type === "set") {
        projected = patchPathImmutable(
          projected,
          buffer.edit.path,
          cloneJson(buffer.edit.value),
        );
      }
    }
    const valid = active.filter((buffer) => !buffer.conflict);
    for (let offset = 0; offset < valid.length; offset += 100) {
      if (!(await send("patch", valid.slice(offset, offset + 100), editVersion, explicit))) {
        return false;
      }
    }
    return valid.length === active.length;
  }

  async function save(): Promise<void> {
    clearTimer();
    const buffers = [...data.buffers.values()].filter(
      (buffer) => buffer.ready && !buffer.conflict,
    );
    const saved = await dispatch(buffers, () => flush(buffers, false), false, false);
    if (
      saved &&
      !scheduled &&
      !data.error &&
      [...data.buffers.values()].some(
        (buffer) => buffer.ready && !buffer.conflict,
      )
    ) {
      await save();
    }
  }

  async function resolveConflict(
    resolution: "local" | "remote" | "discard-invalid",
  ) {
    clearTimer();
    const buffers = [...data.buffers.values()].filter(
      (buffer) =>
        resolution !== "discard-invalid" || buffer.conflict === "target",
    );
    return dispatch(
      buffers,
      async () => {
        await load();
        if (resolution !== "local") {
          consume(buffers);
          data.error = "";
          return true;
        }
        for (const buffer of buffers) {
          buffer.conflict =
            !buffer.orphaned &&
            data.snapshot &&
            targetExistsInSnapshot(buffer.edit, data.snapshot)
              ? false
              : "target";
          buffer.ready = true;
        }
        if (buffers.some((buffer) => buffer.conflict === "target")) {
          data.error =
            "部分编辑目标已不存在，请查看保留输入并放弃失效编辑，或重新在目标条目中输入。";
          return false;
        }
        return flush(buffers, true);
      },
      false,
      true,
    );
  }

  function action(type: "confirm" | "cancel") {
    clearTimer();
    const boundary = editVersion;
    const buffers = [...data.buffers.values()];
    if (type === "confirm") {
      for (const buffer of buffers) buffer.ready = true;
    }
    return dispatch(
      buffers,
      async (resumed) => {
        if (resumed?.type === type && resumed.boundary === boundary) return true;
        if (
          type === "confirm" &&
          (!(await flush(buffers, true)) || data.snapshot?.issues.length)
        ) {
          return false;
        }
        return send(
          type,
          type === "cancel" ? buffers : [],
          boundary,
          true,
        );
      },
      false,
      true,
    );
  }

  function applyStructure(
    editInput: SettingsEdit | SettingsEdit[],
    onApplied?: (changes: SettingsStructure[]) => void,
    expectedRevision?: string,
  ) {
    clearTimer();
    const list = Array.isArray(editInput) ? editInput : [editInput];
    const buffers = [...data.buffers.values()].filter((buffer) => buffer.ready);
    const operations: SettingsDraftBuffer[] = list.map((entry) => ({
      edit: cloneJson(entry),
      version: ++editVersion,
      ready: true,
      conflict: false,
    }));
    return dispatch(
      [...buffers, ...operations],
      async () => {
        if (
          !(await flush(buffers, true)) ||
          conflict.value ||
          operations.some((operation) => operation.orphaned) ||
          (expectedRevision !== undefined && data.snapshot?.revision !== expectedRevision)
        ) {
          return false;
        }
        const saved = await send("patch", operations, editVersion, true);
        const applied = operations.find(
          (operation) => operation.applied?.observation === observation,
        );
        if (saved && applied?.applied) {
          onApplied?.(applied.applied.changes);
        }
        return saved;
      },
      false,
      true,
    );
  }

  function start() {
    if (visible) return;
    visible = true;
    if (!data.snapshot) void load();
    else subscribe();
  }

  function stop() {
    visible = false;
    release?.();
    release = undefined;
    generation += 1;
    data.loading = false;
  }

  async function flushInputs() {
    for (const buffer of data.buffers.values()) buffer.ready = true;
    await save();
    return !data.error && !data.buffers.size;
  }

  return {
    data,
    dirty,
    conflict,
    structuralConflicts,
    values,
    overrides,
    secretInputs,
    mergedDifferences,
    secretInput,
    load,
    start,
    stop,
    edit,
    queue,
    save,
    flushInputs,
    action,
    rename: (path: string[], name: string) =>
      applyStructure({ type: "rename", path, name }),
    applyStructure,
    onStructure(
      listener: (changes: SettingsStructure[], own: boolean) => void,
    ) {
      structureListeners.add(listener);
      return () => {
        structureListeners.delete(listener);
      };
    },
    resolveConflict,
  };
}
