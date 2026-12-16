import type { Component } from "vue";

export interface WorkbenchOption {
  value: string;
  label: string;
  description?: string;
  group?: string;
  disabled?: boolean;
  icon?: Component;
}

export interface WorkbenchOptionRequest {
  query: string;
  cursor?: string;
  signal: AbortSignal;
}

export interface WorkbenchOptionPage {
  items: readonly WorkbenchOption[];
  nextCursor?: string;
}

export type WorkbenchOptionLoader = (request: WorkbenchOptionRequest) => Promise<WorkbenchOptionPage>;
