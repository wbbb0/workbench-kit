const defaults = {
  draft: "消息草稿",
  placeholder: "输入消息，Enter 发送，Shift+Enter 换行",
  submit: "发送",
  submitting: "正在提交",
  addAttachment: "添加附件",
  code: "代码",
  copyCode: "复制代码",
  expandCode: (lines: number) => `展开长代码（${lines} 行）`,
  unavailableAttachment: (label: string) => `附件不可用：${label}`,
  recordDetail: "查看记录详情",
  authorDetail: (author: string) => `${author}：查看详情`,
  headingDetail: (heading: string) => `查看详情：${heading}`,
  fullDetail: "查看完整详情",
  expand: (heading: string) => `展开：${heading}`,
  collapse: (heading: string) => `收起：${heading}`,
  metrics: "性能统计",
  latest: (unread: number) => unread ? `${unread} 条新消息 · 回到最新 ↓` : "回到最新 ↓",
  loading: "正在加载",
};

export type MessageLabels = typeof defaults;

export function resolveMessageLabels(overrides?: Partial<MessageLabels>): MessageLabels {
  if (!overrides) return defaults;
  const defined = Object.entries(overrides).filter(([, value]) => value !== undefined);
  return { ...defaults, ...Object.fromEntries(defined) };
}
