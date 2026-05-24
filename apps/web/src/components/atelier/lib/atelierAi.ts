import type { AtelierWorkspace, BrowserFrameNode } from "../../../stores/atelierStore";
import type { FrameId } from "./atelierIds";
import type { AtelierElementRect } from "./atelierEventBus";

export type AtelierEditResolution =
  | { kind: "none" }
  | { kind: "ambiguous"; names: string[] }
  | { kind: "localhost"; frame: BrowserFrameNode }
  | { kind: "branch"; frame: BrowserFrameNode };

const QUOTED_TARGET_PATTERN = /["']([^"']+)["']/g;
const USER_REQUEST_MARKER = "User request:\n";
const ATELIER_CONTEXT_MARKER = "\n\nAtelier context:";

export interface ClickedAtelierElement {
  frame: BrowserFrameNode;
  tagName: string;
  selector: string;
  text?: string;
  rect: AtelierElementRect;
  outerHtmlExcerpt: string;
}

function key(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function orderedFrames(workspace: AtelierWorkspace): BrowserFrameNode[] {
  return workspace.frameOrder
    .map((frameId) => workspace.frames[frameId])
    .filter((frame): frame is BrowserFrameNode => Boolean(frame));
}

export function resolveAtelierEditTarget(
  prompt: string,
  frames: readonly BrowserFrameNode[],
): AtelierEditResolution {
  const byName = new Map(frames.map((frame) => [key(frame.name), frame]));
  for (const match of prompt.matchAll(QUOTED_TARGET_PATTERN)) {
    const quoted = key(match[1] ?? "");
    const frame = byName.get(quoted);
    if (!frame) continue;
    return frame.source === "branch" ? { kind: "branch", frame } : { kind: "localhost", frame };
  }

  const normalizedPrompt = key(prompt);
  const matches = frames.filter((frame) => normalizedPrompt.includes(key(frame.name)));
  if (matches.length === 0) return { kind: "none" };
  if (matches.length > 1) return { kind: "ambiguous", names: matches.map((frame) => frame.name) };
  const frame = matches[0]!;
  return frame.source === "branch" ? { kind: "branch", frame } : { kind: "localhost", frame };
}

export function looksLikeAtelierEditRequest(prompt: string): boolean {
  return /^(change|edit|update|replace|make|fix|modify|add|remove)\b/i.test(prompt.trim());
}

export function extractAtelierUserPrompt(messageText: string): string {
  const start = messageText.indexOf(USER_REQUEST_MARKER);
  if (start === -1) return messageText;
  const requestStart = start + USER_REQUEST_MARKER.length;
  const contextStart = messageText.indexOf(ATELIER_CONTEXT_MARKER, requestStart);
  return messageText.slice(requestStart, contextStart === -1 ? undefined : contextStart).trim();
}

export function buildAtelierAgentPrompt(input: {
  userPrompt: string;
  workspace: AtelierWorkspace;
  frames: readonly BrowserFrameNode[];
  selectedFrameId: FrameId | null;
  targetFrame: BrowserFrameNode | null;
  clickedElement?: ClickedAtelierElement;
}): string {
  const selectedFrame = input.selectedFrameId
    ? input.workspace.frames[input.selectedFrameId]
    : null;
  const frameSummary = input.frames
    .map((frame) =>
      [
        `- ${frame.name}`,
        `  source: ${frame.source}`,
        `  url: ${frame.url}`,
        frame.branchPath ? `  branchPath: ${frame.branchPath}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n");

  return [
    input.clickedElement || input.targetFrame
      ? "You are editing the UI for this Atelier branch/worktree."
      : "You are helping inside this Atelier branch/worktree.",
    "",
    "User request:",
    input.userPrompt,
    "",
    "Atelier context:",
    `- atelierId: ${input.workspace.id}`,
    `- branch: ${input.workspace.branch ?? "unknown"}`,
    `- worktreePath: ${input.workspace.worktreePath ?? input.workspace.cwd ?? "unknown"}`,
    selectedFrame ? `- selectedFrame: ${selectedFrame.name} (${selectedFrame.url})` : null,
    input.clickedElement
      ? `- targetFrame: ${input.clickedElement.frame.name} (${input.clickedElement.frame.url})`
      : input.targetFrame
        ? `- targetFrame: ${input.targetFrame.name} (${input.targetFrame.url})`
        : null,
    "",
    input.clickedElement
      ? [
          "Clicked element:",
          `- frame: ${input.clickedElement.frame.name}`,
          `- route: ${input.clickedElement.frame.branchPath ?? input.clickedElement.frame.url}`,
          `- tagName: ${input.clickedElement.tagName}`,
          `- selector: ${input.clickedElement.selector}`,
          `- rect: x=${input.clickedElement.rect.x}, y=${input.clickedElement.rect.y}, w=${input.clickedElement.rect.w}, h=${input.clickedElement.rect.h}`,
          input.clickedElement.text ? `- text: ${input.clickedElement.text}` : null,
          "- outerHTML excerpt:",
          "```html",
          input.clickedElement.outerHtmlExcerpt || "(empty)",
          "```",
        ]
          .filter((line): line is string => line !== null)
          .join("\n")
      : null,
    "",
    "Branch frames:",
    frameSummary || "- none",
    "",
    "Instructions:",
    "- Make code changes in the current branch/worktree to satisfy the user request.",
    "- Use the target frame route/page as the UI context when a target frame is provided.",
    input.clickedElement
      ? "- The user clicked this specific element as the edit target; do not ask which element."
      : null,
    input.clickedElement
      ? `- Before editing, locate the source component in ${input.workspace.worktreePath ?? input.workspace.cwd ?? "the current worktree"} corresponding to this element. Use the selector, tagName, HTML excerpt, and branchPath/rendered route. Read the component to understand both its logic (props, event handlers, state) and its styling (Tailwind classes, CSS modules, design tokens).`
      : null,
    input.clickedElement
      ? "- Make the minimum change that satisfies the user's request; preserve unrelated behavior and styles."
      : null,
    "- Do not edit iframe DOM directly; modify source code and rely on the dev server refresh.",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}
