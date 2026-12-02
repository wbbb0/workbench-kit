interface FenceState {
  char: "`" | "~" | null;
  len: number;
  containerIndent: number;
}

function advanceFence(state: FenceState, line: string): FenceState {
  const clean = line.replace(/\r$/, "");
  if (!state.char) {
    const open = /^( {0,3}(?:(?:[-*+]|\d+[.)])[ \t]+)?)(`{3,}|~{3,})(.*)$/.exec(clean);
    if (open) {
      const prefix = open[1] ?? "";
      const marker = open[2]!;
      const info = open[3] ?? "";
      const ch = marker[0] as "`" | "~";
      if (ch !== "`" || !info.includes("`")) {
        const hasListMarker = /(?:[-*+]|\d+[.)])[ \t]+$/.test(prefix);
        return {
          char: ch,
          len: marker.length,
          containerIndent: hasListMarker ? prefix.length : 0,
        };
      }
    }
    return state;
  }
  const close = /^( *)(`{3,}|~{3,})[ \t]*$/.exec(clean);
  if (close) {
    const spaces = close[1]!.length;
    const marker = close[2]!;
    if (
      spaces <= state.containerIndent + 3 &&
      marker[0] === state.char &&
      marker.length >= state.len
    ) {
      return { char: null, len: 0, containerIndent: 0 };
    }
  }
  return state;
}

/** 将尾部未闭合的代码围栏临时拆出（跳过昂贵高亮），已闭合前缀正常渲染并高亮。 */
export function splitStreamingSource(raw: string): {
  closed: string;
  openTail?: { lang: string; code: string };
} {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let state: FenceState = { char: null, len: 0, containerIndent: 0 };
  let openLineIndex = -1;
  let openLang = "";

  for (let i = 0; i < lines.length; i++) {
    const prev = state;
    state = advanceFence(state, lines[i]!);
    if (!prev.char && state.char) {
      openLineIndex = i;
      const match = /^ {0,3}(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:`{3,}|~{3,})[ \t]*([^\s`]*)/.exec(
        lines[i]!,
      );
      openLang = match?.[1] ?? "";
    } else if (prev.char && !state.char) {
      openLineIndex = -1;
      openLang = "";
    }
  }

  if (state.char && openLineIndex >= 0) {
    return {
      closed: lines.slice(0, openLineIndex).join("\n"),
      openTail: {
        lang: openLang,
        code: lines.slice(openLineIndex + 1).join("\n"),
      },
    };
  }
  return { closed: raw };
}

/** 将已闭合的 Markdown 正文按安全顶层块切分，便于对已定型块做增量 HTML 缓存。 */
export function splitStableBlocks(closed: string): string[] {
  if (!closed) return [];
  // 含引用式链接定义时绕过分块，保持 CommonMark 跨块引用语义完整
  if (/^[ \t]{0,3}\[[^\]]+\]:/m.test(closed)) return [closed];
  const lines = closed.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let state: FenceState = { char: null, len: 0, containerIndent: 0 };
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    state = advanceFence(state, line);
    if (state.char || line.trim() !== "") continue;
    let next = i + 1;
    while (next < lines.length && lines[next]!.trim() === "") next++;
    if (next >= lines.length) break;
    const nextLine = lines[next]!;
    // 跳过列表/引用/缩进续行，避免破坏跨空行结构
    if (/^(?:[ \t]+|[-*+][ \t]|\d+[.)][ \t]|>)/.test(nextLine)) {
      i = next - 1;
      continue;
    }
    const chunk = lines.slice(start, next).join("\n");
    if (chunk.trim()) blocks.push(chunk);
    start = next;
    i = next - 1;
  }
  const rest = lines.slice(start).join("\n");
  if (rest) blocks.push(rest);
  return blocks;
}
