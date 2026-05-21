import type { ProjectEntry } from "@t3tools/contracts";

export interface CodebaseFileStat {
  readonly path: string;
  readonly insertions: number;
  readonly deletions: number;
}

export interface CodebaseTreeDirectoryNode {
  readonly kind: "directory";
  readonly name: string;
  readonly path: string;
  readonly children: CodebaseTreeNode[];
  readonly stat?: {
    readonly insertions: number;
    readonly deletions: number;
  };
}

export interface CodebaseTreeFileNode {
  readonly kind: "file";
  readonly name: string;
  readonly path: string;
  readonly stat?: {
    readonly insertions: number;
    readonly deletions: number;
  };
}

export type CodebaseTreeNode = CodebaseTreeDirectoryNode | CodebaseTreeFileNode;

interface MutableDirectoryNode {
  readonly kind: "directory";
  readonly name: string;
  readonly path: string;
  readonly directories: Map<string, MutableDirectoryNode>;
  readonly files: CodebaseTreeFileNode[];
  stat: {
    insertions: number;
    deletions: number;
  };
}

export function projectEntryName(entry: Pick<ProjectEntry, "path">): string {
  const separatorIndex = entry.path.lastIndexOf("/");
  return separatorIndex === -1 ? entry.path : entry.path.slice(separatorIndex + 1);
}

export function sortProjectEntriesForTree(entries: readonly ProjectEntry[]): ProjectEntry[] {
  return [...entries].toSorted((left, right) => {
    if (left.kind !== right.kind) {
      return left.kind === "directory" ? -1 : 1;
    }
    return projectEntryName(left).localeCompare(projectEntryName(right));
  });
}

export function buildCodebaseFileTree(files: readonly CodebaseFileStat[]): CodebaseTreeNode[] {
  const root: MutableDirectoryNode = {
    kind: "directory",
    name: "",
    path: "",
    directories: new Map(),
    files: [],
    stat: { insertions: 0, deletions: 0 },
  };

  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let directory = root;
    directory.stat.insertions += file.insertions;
    directory.stat.deletions += file.deletions;

    for (let index = 0; index < parts.length - 1; index += 1) {
      const name = parts[index]!;
      const path = directory.path ? `${directory.path}/${name}` : name;
      let child = directory.directories.get(name);
      if (!child) {
        child = {
          kind: "directory",
          name,
          path,
          directories: new Map(),
          files: [],
          stat: { insertions: 0, deletions: 0 },
        };
        directory.directories.set(name, child);
      }
      child.stat.insertions += file.insertions;
      child.stat.deletions += file.deletions;
      directory = child;
    }

    directory.files.push({
      kind: "file",
      name: parts.at(-1)!,
      path: file.path,
      stat: {
        insertions: file.insertions,
        deletions: file.deletions,
      },
    });
  }

  return toTreeNodes(root);
}

function toTreeNodes(directory: MutableDirectoryNode): CodebaseTreeNode[] {
  const directories = [...directory.directories.values()]
    .toSorted((left, right) => left.name.localeCompare(right.name))
    .map<CodebaseTreeDirectoryNode>((child) => ({
      kind: "directory",
      name: child.name,
      path: child.path,
      stat: child.stat,
      children: toTreeNodes(child),
    }));
  const files = [...directory.files].toSorted((left, right) => left.name.localeCompare(right.name));
  return [...directories, ...files];
}
