import type { ByteSizeScale, DurationTimescale, SchemaMeta } from "./types.js";

export interface ScaledUnit<TUnit extends string = string> {
  unit: TUnit;
  label: string;
  scale: number;
}

export interface DurationUnit {
  timescale: DurationTimescale;
  label: string;
  scale: number;
}

export interface ByteSizeUnit {
  byteScale: ByteSizeScale;
  label: string;
  scale: number;
}

export const DURATION_UNITS: readonly DurationUnit[] = [
  { timescale: "ms", label: "毫秒", scale: 1 },
  { timescale: "s", label: "秒", scale: 1000 },
  { timescale: "min", label: "分钟", scale: 60000 },
  { timescale: "h", label: "小时", scale: 3600000 },
  { timescale: "d", label: "天", scale: 86400000 },
];

export const DURATION_SCALES: Readonly<Record<DurationTimescale, number>> = {
  ms: 1,
  s: 1000,
  min: 60000,
  h: 3600000,
  d: 86400000,
};

export const BYTE_SIZE_UNITS: readonly ByteSizeUnit[] = [
  { byteScale: "B", label: "B", scale: 1 },
  { byteScale: "KiB", label: "KiB", scale: 1024 },
  { byteScale: "MiB", label: "MiB", scale: 1024 * 1024 },
  { byteScale: "GiB", label: "GiB", scale: 1024 * 1024 * 1024 },
];

export const BYTE_SIZE_SCALES: Readonly<Record<ByteSizeScale, number>> = {
  B: 1,
  KiB: 1024,
  MiB: 1024 * 1024,
  GiB: 1024 * 1024 * 1024,
};

function formatWithUnit(
  raw: number,
  unit: { label: string; scale: number },
): string {
  if (!Number.isFinite(raw)) return "";
  const value = raw / unit.scale;
  const formatted = Number.isInteger(value)
    ? String(value)
    : String(Number(value.toFixed(3)));
  return `${formatted}${unit.label}`;
}

export function formatDurationValue(
  ms: number,
  preferred?: DurationTimescale,
): string {
  const unit =
    (preferred && DURATION_UNITS.find((entry) => entry.timescale === preferred)) ??
    DURATION_UNITS[0]!;
  return formatWithUnit(ms, unit);
}

export function formatByteSizeValue(
  bytes: number,
  preferred?: ByteSizeScale,
): string {
  const unit =
    (preferred && BYTE_SIZE_UNITS.find((entry) => entry.byteScale === preferred)) ??
    BYTE_SIZE_UNITS[0]!;
  return formatWithUnit(bytes, unit);
}

export interface NumberScaleSpec {
  kind: "duration" | "byteSize";
  defaultScale: number;
  label: string;
  units: readonly { label: string; scale: number }[];
}

export function resolveNumberScale(
  schema: Pick<SchemaMeta, "format" | "timescale" | "byteScale">,
): NumberScaleSpec | undefined {
  if (schema.format === "duration") {
    return {
      kind: "duration",
      defaultScale: DURATION_SCALES[schema.timescale ?? "ms"],
      label: "时长",
      units: DURATION_UNITS,
    };
  }
  if (schema.format === "byteSize") {
    return {
      kind: "byteSize",
      defaultScale: BYTE_SIZE_SCALES[schema.byteScale ?? "B"],
      label: "大小",
      units: BYTE_SIZE_UNITS,
    };
  }
  return undefined;
}
