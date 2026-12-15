import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "@lucide/vue";

/** 常驻提示和临时 toast 共用级别、图标和主题色。 */
export const noticePresentation = {
  info: { icon: Info, tone: "border-border-info bg-surface-info text-info" },
  success: { icon: CheckCircle2, tone: "border-border-success bg-surface-success text-success" },
  warning: { icon: AlertTriangle, tone: "border-border-warning bg-surface-warning text-warning" },
  error: { icon: AlertCircle, tone: "border-border-danger bg-surface-danger text-danger" }
} as const;

export type WorkbenchNoticeLevel = keyof typeof noticePresentation;
