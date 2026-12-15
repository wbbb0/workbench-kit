import { computed, provide, shallowRef, type InjectionKey, type ShallowRef, type Ref } from "vue";
import type { SettingsSnapshotBase } from "@workbench-kit/schema";
import type {
  MergedDraftDifference,
  SettingsDraftStateData,
} from "./settingsDraftState.js";

/** 让同一设置页的工具栏感知尚未失焦的输入，提交前可同步写入草稿。 */
export const pendingSettingInput: InjectionKey<ShallowRef<(() => void) | undefined>> =
  Symbol("pendingSettingInput");

export function providePendingSettingInput() {
  const pending = shallowRef<() => void>();
  provide(pendingSettingInput, pending);
  return pending;
}

export interface DraftActionsSource<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
> {
  data: SettingsDraftStateData<TSnapshot>;
  dirty: Ref<boolean>;
  conflict: Ref<boolean>;
  mergedDifferences: Ref<MergedDraftDifference[]>;
}

/** 统一推导设置工作栏的状态文本、问题标记、差异数量与按钮禁用态。 */
export function useSettingsDraftActions<
  TSnapshot extends SettingsSnapshotBase = SettingsSnapshotBase,
>(state: DraftActionsSource<TSnapshot>, pending?: Ref<(() => void) | undefined>) {
  const dirty = computed(() => !!pending?.value || state.dirty.value);
  const snapshot = computed(() => state.data.snapshot);
  const differences = computed(() => state.mergedDifferences.value);
  const differenceCount = computed(() => differences.value.length);
  const hasDraftOrDirty = computed(
    () => dirty.value || !!snapshot.value?.draft,
  );
  const hasProblem = computed(
    () =>
      !!state.data.error ||
      state.conflict.value ||
      !!snapshot.value?.draft?.conflicted ||
      snapshot.value?.lastCommit?.status === "unknown" ||
      snapshot.value?.activationStatus === "apply_failed" ||
      !!snapshot.value?.issues.length,
  );
  const statusText = computed(() =>
    state.data.committing
      ? "正在提交配置"
      : state.data.error
        ? "操作失败，点击查看"
        : state.conflict.value || snapshot.value?.draft?.conflicted
          ? "配置有冲突，点击处理"
          : snapshot.value?.lastCommit?.status === "unknown"
            ? "保存结果待核对"
            : snapshot.value?.issues.length
              ? "配置未通过校验，点击查看"
              : dirty.value
                ? state.data.saving
                  ? "正在同步草稿"
                  : "有未保存输入"
                : snapshot.value?.draft
                  ? "有待保存修改"
                  : snapshot.value?.activationStatus === "apply_failed"
                    ? "配置生效失败，点击查看"
                    : snapshot.value?.activationStatus === "restart_required"
                      ? "配置待重启生效"
                      : snapshot.value?.activationStatus === "pending"
                        ? "配置等待加载"
                        : "无待保存修改",
  );
  const canCancel = computed(
    () => !state.data.committing && hasDraftOrDirty.value,
  );
  const canConfirm = computed(
    () =>
      !state.data.committing &&
      !state.conflict.value &&
      hasDraftOrDirty.value,
  );

  return {
    snapshot,
    differences,
    differenceCount,
    hasDraftOrDirty,
    hasProblem,
    statusText,
    canCancel,
    canConfirm,
  };
}
