import type {
  WorkbenchOption,
  WorkbenchOptionLoader,
} from "./optionPickerTypes.js";

export interface WorkbenchFilterField {
  key: string;
  label: string;
  /** 常驻选择器的空值文案。常驻项单独重置，不参与附加条件的清除。 */
  pinnedLabel?: string;
  searchable?: boolean;
  options?: readonly WorkbenchOption[];
  loadOptions?: WorkbenchOptionLoader;
}

/** 每个 key 对应一项生效条件。没有对应 field 的条件仅提供移除操作。 */
export interface WorkbenchFilter {
  key: string;
  value: string;
  label: string;
  removeLabel?: string;
}
