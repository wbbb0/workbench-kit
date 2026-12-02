type Row = { id: string };

/** 仅统计旧末项之后的全新行；窗口整体替换或旧行移位不会增加未读。 */
export function timelineChange(
  old: readonly Row[],
  rows: readonly Row[],
  appendOnly = false,
) {
  const first = old[0]?.id;
  const last = old.at(-1)?.id;
  if (first === undefined || last === undefined || !rows.length)
    return { added: 0, prepended: false };

  const sameFirst = rows[0]!.id === first;
  const sameLast = rows.at(-1)!.id === last;
  if (sameFirst && sameLast) return { added: 0, prepended: false };
  if (
    appendOnly &&
    sameFirst &&
    rows.length > old.length &&
    rows[old.length - 1]!.id === last
  )
    return { added: rows.length - old.length, prepended: false };

  const prepended = !sameFirst && rows.some((row) => row.id === first);
  const end = sameLast
    ? rows.length - 1
    : rows.findIndex((row) => row.id === last);
  if (end < 0 || end === rows.length - 1) return { added: 0, prepended };

  const known = new Set(old.map((row) => row.id));
  let added = 0;
  for (let i = end + 1; i < rows.length; i++) {
    if (!known.has(rows[i]!.id)) added++;
  }
  return { added, prepended };
}
