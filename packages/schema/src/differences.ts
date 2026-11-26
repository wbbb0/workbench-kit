import type { SettingsDifference } from "./types.js";
import { isPlainObject } from "./traversal.js";

export const deepJsonEqual = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function computeValueDifferences(
  before: unknown,
  after: unknown,
  path: string[] = [],
): SettingsDifference[] {
  if (deepJsonEqual(before, after)) return [];
  if (isPlainObject(before) && isPlainObject(after)) {
    return [
      ...new Set([...Object.keys(before), ...Object.keys(after)]),
    ].flatMap((key) =>
      computeValueDifferences(before[key], after[key], [...path, key]),
    );
  }
  return [
    {
      path,
      ...(before === undefined ? {} : { before }),
      ...(after === undefined ? {} : { after }),
    },
  ];
}
