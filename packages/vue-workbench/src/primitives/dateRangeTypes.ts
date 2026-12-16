export type WorkbenchDateRangeValue = { start: string; end: string };

export type WorkbenchDateRangePreset = {
  key: string;
  label: string;
  value: WorkbenchDateRangeValue;
};

export type WorkbenchDateRangeOption =
  | WorkbenchDateRangePreset
  | { key: string; label: string; value: null };

export type WorkbenchDateRangeSelection =
  | { kind: "preset"; key: string }
  | ({ kind: "custom" } & WorkbenchDateRangeValue);

const presetLabels = {
  today: "今日",
  yesterday: "昨日",
  "7d": "近 7 天",
  "30d": "近 30 天",
  month: "本月",
  all: "全部历史",
};

export type WorkbenchDateRangePresetKey = keyof typeof presetLabels;

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(`${value}T`);
}

/** today 是调用方时区里的自然日。日期未知时，有界选项保留为空日期。 */
export function createDateRangePresets({ today, presets }: {
  today: string;
  presets: readonly WorkbenchDateRangePresetKey[];
}): WorkbenchDateRangeOption[] {
  const end = isCalendarDate(today) ? today : "";
  function before(days: number) {
    if (!end) return "";
    const date = new Date(`${end}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - days);
    return date.getUTCFullYear() > 0 ? date.toISOString().slice(0, 10) : "";
  }

  const ranges: Record<WorkbenchDateRangePresetKey, () => WorkbenchDateRangeValue | null> = {
    today: () => ({ start: end, end }),
    yesterday: () => {
      const day = before(1);
      return { start: day, end: day };
    },
    "7d": () => ({ start: before(6), end }),
    "30d": () => ({ start: before(29), end }),
    month: () => ({ start: end ? `${end.slice(0, 7)}-01` : "", end }),
    all: () => null,
  };
  return [...new Set(presets)].map((key) => ({ key, label: presetLabels[key], value: ranges[key]() }));
}
