import { scopeProjectRef } from "@t3tools/client-runtime";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vitest";

import type { AtelierWorkspace, BrowserFrameNode } from "../../../stores/atelierStore";
import { AtelierId, FrameId } from "./atelierIds";
import {
  buildAtelierAgentPrompt,
  extractAtelierUserPrompt,
  looksLikeAtelierEditRequest,
  resolveAtelierEditTarget,
} from "./atelierAi";

const environmentId = EnvironmentId.make("environment-local");
const projectId = ProjectId.make("project-1");
const projectRef = scopeProjectRef(environmentId, projectId);

function frame(
  id: string,
  name: string,
  source: BrowserFrameNode["source"],
  url: string,
  branchPath?: string,
): BrowserFrameNode {
  const parsedUrl = new URL(url);
  return {
    id: FrameId.make(id),
    name,
    source,
    url,
    ...(source === "branch"
      ? {
          branchOrigin: parsedUrl.origin,
          branchPath: branchPath ?? (parsedUrl.pathname || "/"),
        }
      : {}),
    x: 0,
    y: 0,
    w: 960,
    h: 640,
    zIndex: 1,
  };
}

function workspace(frames: BrowserFrameNode[]): AtelierWorkspace {
  return {
    id: AtelierId.make("atelier-1"),
    environmentId,
    projectRef,
    projectKey: `${environmentId}:${projectId}`,
    sourceThreadId: ThreadId.make("thread-source"),
    branch: "feature/homepage-icon",
    worktreePath: "/tmp/project/.t3/worktrees/homepage-icon",
    cwd: "/tmp/project/.t3/worktrees/homepage-icon",
    aiThreadId: null,
    title: "Atelier",
    frames: Object.fromEntries(frames.map((item) => [item.id, item])),
    frameOrder: frames.map((item) => item.id),
    viewport: { tx: 0, ty: 0, scale: 1 },
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("atelier AI edit target resolution", () => {
  it("resolves quoted branch frame names before loose prompt matches", () => {
    const homepage = frame("frame-home", "Homepage", "branch", "http://localhost:5173/");
    const home = frame("frame-home-short", "Home", "branch", "http://localhost:5173/home");

    expect(resolveAtelierEditTarget('Change icon in "Homepage"', [home, homepage])).toEqual({
      kind: "branch",
      frame: homepage,
    });
  });

  it("matches unquoted frame names case-insensitively", () => {
    const homepage = frame("frame-home", "Homepage", "branch", "http://localhost:5173/");

    expect(resolveAtelierEditTarget("change icon in homepage", [homepage])).toEqual({
      kind: "branch",
      frame: homepage,
    });
  });

  it("flags localhost frames so edit actions can ask for a branch frame", () => {
    const docs = frame("frame-docs", "Docs", "localhost", "http://localhost:3000/docs");

    expect(resolveAtelierEditTarget('Change title in "Docs"', [docs])).toEqual({
      kind: "localhost",
      frame: docs,
    });
  });

  it("reports ambiguous loose matches", () => {
    const home = frame("frame-home", "Home", "branch", "http://localhost:5173/home");
    const homepage = frame("frame-homepage", "Homepage", "branch", "http://localhost:5173/");

    expect(resolveAtelierEditTarget("Change Homepage icon", [home, homepage])).toEqual({
      kind: "ambiguous",
      names: ["Home", "Homepage"],
    });
  });

  it("classifies edit-style prompts", () => {
    expect(looksLikeAtelierEditRequest('Change icon in "Homepage"')).toBe(true);
    expect(looksLikeAtelierEditRequest("What route is this frame showing?")).toBe(false);
  });
});

describe("atelier AI prompt context", () => {
  it("includes branch, worktree, selected frame, target frame, and branch path context", () => {
    const homepage = frame("frame-home", "Homepage", "branch", "http://localhost:5173/", "/");
    const settings = frame(
      "frame-settings",
      "Settings",
      "branch",
      "http://localhost:5173/settings",
      "/settings",
    );
    const prompt = buildAtelierAgentPrompt({
      userPrompt: 'Change icon in "Homepage"',
      workspace: workspace([homepage, settings]),
      frames: [homepage, settings],
      selectedFrameId: settings.id,
      targetFrame: homepage,
    });

    expect(prompt).toContain("branch: feature/homepage-icon");
    expect(prompt).toContain("worktreePath: /tmp/project/.t3/worktrees/homepage-icon");
    expect(prompt).toContain("selectedFrame: Settings (http://localhost:5173/settings)");
    expect(prompt).toContain("targetFrame: Homepage (http://localhost:5173/)");
    expect(prompt).toContain("branchPath: /settings");
  });

  it("extracts the original user prompt from hidden-thread context messages", () => {
    const homepage = frame("frame-home", "Homepage", "branch", "http://localhost:5173/");
    const message = buildAtelierAgentPrompt({
      userPrompt: 'Change icon in "Homepage"',
      workspace: workspace([homepage]),
      frames: [homepage],
      selectedFrameId: null,
      targetFrame: homepage,
    });

    expect(extractAtelierUserPrompt(message)).toBe('Change icon in "Homepage"');
  });

  it("includes clicked element context for direct AI edits", () => {
    const homepage = frame("frame-home", "Homepage", "branch", "http://localhost:5173/", "/");
    const prompt = buildAtelierAgentPrompt({
      userPrompt: "Make this red and bold",
      workspace: workspace([homepage]),
      frames: [homepage],
      selectedFrameId: null,
      targetFrame: null,
      clickedElement: {
        frame: homepage,
        tagName: "button",
        selector: 'main:nth-of-type(1) > button[data-testid="cta"]',
        rect: { x: 16, y: 24, w: 120, h: 40 },
        text: "Get started",
        outerHtmlExcerpt: '<button data-testid="cta" class="text-blue-500">Get started</button>',
      },
    });

    expect(prompt).toContain("Clicked element:");
    expect(prompt).toContain("targetFrame: Homepage (http://localhost:5173/)");
    expect(prompt).toContain('selector: main:nth-of-type(1) > button[data-testid="cta"]');
    expect(prompt).toContain(
      "The user clicked this specific element as the edit target; do not ask which element.",
    );
    expect(prompt).toContain(
      "Read the component to understand both its logic (props, event handlers, state) and its styling",
    );
  });
});
