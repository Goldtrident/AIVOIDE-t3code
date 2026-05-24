import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { afterEach, describe, expect, it } from "vitest";

import { AtelierId, FrameId } from "../components/atelier/lib/atelierIds";
import { makeUniqueFrameName, migratePersistedAtelierState, useAtelierStore } from "./atelierStore";

const environmentId = EnvironmentId.make("environment-local");
const projectId = ProjectId.make("project-1");
const projectRef = scopeProjectRef(environmentId, projectId);
const projectKey = scopedProjectKey(projectRef);

afterEach(() => {
  useAtelierStore.setState({ workspaces: {} });
});

describe("atelier frame metadata", () => {
  it("generates case-insensitive unique frame names", () => {
    expect(
      makeUniqueFrameName("Homepage", [
        { id: FrameId.make("frame-1"), name: "homepage" },
        { id: FrameId.make("frame-2"), name: "Homepage 2" },
      ]),
    ).toBe("Homepage 3");
  });

  it("adds frames with unique names and source metadata", () => {
    const workspaceId = useAtelierStore.getState().createWorkspace(projectRef);
    const firstFrameId = useAtelierStore
      .getState()
      .addFrame(workspaceId, "http://localhost:5173/", {
        name: "Homepage",
        source: "branch",
        branchOrigin: "http://localhost:5173",
        branchPath: "/",
      });
    const secondFrameId = useAtelierStore
      .getState()
      .addFrame(workspaceId, "http://localhost:3000/", {
        name: "Homepage",
        source: "localhost",
      });

    const workspace = useAtelierStore.getState().workspaces[workspaceId]!;
    expect(workspace.frames[firstFrameId!]!.name).toBe("Homepage");
    expect(workspace.frames[firstFrameId!]!.source).toBe("branch");
    expect(workspace.frames[secondFrameId!]!.name).toBe("Homepage 2");
    expect(workspace.frames[secondFrameId!]!.source).toBe("localhost");
  });

  it("rejects duplicate renames and persists an AI thread id", () => {
    const workspaceId = useAtelierStore.getState().createWorkspace(projectRef);
    const homepageId = useAtelierStore
      .getState()
      .addFrame(workspaceId, "http://localhost:5173/", { name: "Homepage" });
    const settingsId = useAtelierStore
      .getState()
      .addFrame(workspaceId, "http://localhost:5173/settings", { name: "Settings" });

    expect(useAtelierStore.getState().renameFrame(workspaceId, settingsId!, " homepage ")).toBe(
      false,
    );
    expect(
      useAtelierStore.getState().renameFrame(workspaceId, settingsId!, "Account settings"),
    ).toBe(true);
    useAtelierStore.getState().setAiThreadId(workspaceId, ThreadId.make("thread-ai"));

    const workspace = useAtelierStore.getState().workspaces[workspaceId]!;
    expect(workspace.frames[homepageId!]!.name).toBe("Homepage");
    expect(workspace.frames[settingsId!]!.name).toBe("Account settings");
    expect(workspace.aiThreadId).toBe("thread-ai");
  });

  it("migrates persisted frames to unique names, source badges, and null AI thread ids", () => {
    const workspaceId = AtelierId.make("atelier-1");
    const branchFrameId = FrameId.make("frame-branch");
    const localhostFrameId = FrameId.make("frame-localhost");
    const migrated = migratePersistedAtelierState({
      workspaces: {
        [workspaceId]: {
          id: workspaceId,
          environmentId,
          projectRef,
          projectKey,
          sourceThreadId: null,
          branch: "feature/homepage",
          worktreePath: "/tmp/project/.t3/worktrees/homepage",
          cwd: "/tmp/project/.t3/worktrees/homepage",
          title: "Atelier",
          frames: {
            [branchFrameId]: {
              id: branchFrameId,
              url: "http://localhost:5173/",
              title: "Homepage",
              branchOrigin: "http://localhost:5173",
              branchPath: "/",
              x: 0,
              y: 0,
              w: 960,
              h: 640,
              zIndex: 1,
            },
            [localhostFrameId]: {
              id: localhostFrameId,
              url: "http://localhost:3000/",
              title: "Homepage",
              x: 48,
              y: 48,
              w: 960,
              h: 640,
              zIndex: 2,
            },
          },
          frameOrder: [branchFrameId, localhostFrameId],
          viewport: { tx: 0, ty: 0, scale: 1 },
          createdAt: 1,
          updatedAt: 1,
        },
      },
    });

    const workspace = migrated.workspaces[workspaceId]!;
    expect(workspace.aiThreadId).toBeNull();
    expect(workspace.frames[branchFrameId]!.name).toBe("Homepage");
    expect(workspace.frames[branchFrameId]!.source).toBe("branch");
    expect(workspace.frames[localhostFrameId]!.name).toBe("Homepage 2");
    expect(workspace.frames[localhostFrameId]!.source).toBe("localhost");
  });
});
