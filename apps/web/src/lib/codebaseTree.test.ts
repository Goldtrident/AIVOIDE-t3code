import { describe, expect, it } from "vitest";

import { buildCodebaseFileTree, sortProjectEntriesForTree } from "./codebaseTree";

describe("codebaseTree", () => {
  it("sorts directories before files by visible name", () => {
    expect(
      sortProjectEntriesForTree([
        { path: "z-file.ts", kind: "file" },
        { path: "apps/web", kind: "directory", parentPath: "apps" },
        { path: "README.md", kind: "file" },
        { path: "apps/api", kind: "directory", parentPath: "apps" },
      ]).map((entry) => entry.path),
    ).toEqual(["apps/api", "apps/web", "README.md", "z-file.ts"]);
  });

  it("builds a directory-first changed file tree with aggregated stats", () => {
    const tree = buildCodebaseFileTree([
      { path: "apps/web/index.ts", insertions: 3, deletions: 1 },
      { path: "README.md", insertions: 1, deletions: 0 },
      { path: "apps/server/index.ts", insertions: 0, deletions: 2 },
    ]);

    expect(tree).toMatchObject([
      {
        kind: "directory",
        name: "apps",
        path: "apps",
        stat: { insertions: 3, deletions: 3 },
        children: [
          {
            kind: "directory",
            name: "server",
            stat: { insertions: 0, deletions: 2 },
          },
          {
            kind: "directory",
            name: "web",
            stat: { insertions: 3, deletions: 1 },
          },
        ],
      },
      {
        kind: "file",
        name: "README.md",
        path: "README.md",
        stat: { insertions: 1, deletions: 0 },
      },
    ]);
  });
});
