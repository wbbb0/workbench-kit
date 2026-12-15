export type WorkbenchChartKind = "grouped-bar" | "stacked-bar" | "line";

export type WorkbenchChartPoint = {
  key: string;
  label: string;
  values: Readonly<Record<string, number | null | undefined>>;
  detail?: string;
};

export type WorkbenchChartSeries = {
  key: string;
  label: string;
  color?: string;
};

export type WorkbenchChartValueFormat = (
  value: number,
  series: WorkbenchChartSeries,
  point?: WorkbenchChartPoint
) => string;
