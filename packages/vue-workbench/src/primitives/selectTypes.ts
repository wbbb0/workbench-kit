import type { Component } from "vue";
import type { WorkbenchOption, WorkbenchOptionRequest } from "./optionPickerTypes.js";

export type WorkbenchSelectOption = string | (Omit<WorkbenchOption, "label"> & { label?: string });

export type WorkbenchSelectOptionLoader = (request: WorkbenchOptionRequest) => Promise<{
  items: readonly WorkbenchSelectOption[];
  nextCursor?: string;
}>;

export interface WorkbenchSelectAction {
  id: string;
  label: string;
  icon?: Component;
  disabled?: boolean;
}

export type WorkbenchSelectModel<Multiple extends boolean> =
  Multiple extends true ? readonly string[] : string;

export type WorkbenchSelectUpdate<Multiple extends boolean> =
  Multiple extends true ? string[] : string;
