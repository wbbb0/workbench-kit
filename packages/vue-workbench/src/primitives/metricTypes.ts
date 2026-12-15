export type WorkbenchMetricTone = "neutral" | "info" | "success" | "warning" | "danger";

export type WorkbenchMetricProps = {
  label: string;
  value: string | number;
  detail?: string;
  tone?: WorkbenchMetricTone;
};
