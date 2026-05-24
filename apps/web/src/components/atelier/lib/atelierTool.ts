import { MousePointer2Icon, WandSparklesIcon, type LucideIcon } from "lucide-react";

export type AtelierTool = "select" | "aiEdit";

export interface AtelierToolDefinition {
  icon: LucideIcon;
  label: string;
  value: AtelierTool;
}

export const ATELIER_TOOLS: readonly AtelierToolDefinition[] = [
  {
    value: "select",
    label: "Select",
    icon: MousePointer2Icon,
  },
  {
    value: "aiEdit",
    label: "AI Edit",
    icon: WandSparklesIcon,
  },
] as const;
