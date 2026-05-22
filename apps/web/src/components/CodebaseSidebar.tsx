import type { EnvironmentId, ProjectEntry } from "@t3tools/contracts";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2Icon,
  ChevronRightIcon,
  EyeIcon,
  FileSearchIcon,
  FolderClosedIcon,
  FolderIcon,
  GitBranchIcon,
  ListTreeIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { memo, useCallback, useDeferredValue, useMemo, useState, type ComponentType } from "react";

import { openInPreferredEditor } from "../editorPreferences";
import {
  projectListEntriesQueryOptions,
  projectSearchEntriesQueryOptions,
} from "../lib/projectReactQuery";
import {
  buildCodebaseFileTree,
  projectEntryName,
  sortProjectEntriesForTree,
  type CodebaseFileStat,
  type CodebaseTreeNode,
} from "../lib/codebaseTree";
import { readLocalApi } from "../localApi";
import { resolvePathLinkTarget } from "../terminal-links";
import { cn } from "~/lib/utils";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";
import { stackedThreadToast, toastManager } from "./ui/toast";
import { DiffStatLabel } from "./chat/DiffStatLabel";
import { VscodeEntryIcon } from "./chat/VscodeEntryIcon";

type CodebaseSidebarTab = "files" | "changes" | "checks" | "review";

interface CodebaseSidebarProps {
  environmentId: EnvironmentId | null;
  cwd: string | null;
  projectName: string | null;
  changedFiles: readonly CodebaseFileStat[];
  resolvedTheme: "light" | "dark";
  mode: "sidebar" | "sheet" | "embedded";
  onClose: () => void;
}

const SEARCH_LIMIT = 80;
const EMPTY_ENTRIES: ProjectEntry[] = [];

export const CodebaseSidebar = memo(function CodebaseSidebar(props: CodebaseSidebarProps) {
  const [activeTab, setActiveTab] = useState<CodebaseSidebarTab>("files");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery.trim());
  const [expandedDirectories, setExpandedDirectories] = useState<Record<string, boolean>>({});
  const changedFileTree = useMemo(
    () => buildCodebaseFileTree(props.changedFiles),
    [props.changedFiles],
  );
  const hasProject = props.environmentId !== null && props.cwd !== null;
  const searchEntriesQuery = useQuery(
    projectSearchEntriesQueryOptions({
      environmentId: props.environmentId,
      cwd: props.cwd,
      query: deferredSearchQuery,
      limit: SEARCH_LIMIT,
      enabled: hasProject && activeTab === "files" && deferredSearchQuery.length > 0,
    }),
  );

  const openPath = useCallback(
    (relativePath: string) => {
      if (!props.cwd) {
        return;
      }
      const api = readLocalApi();
      if (!api) {
        toastManager.add({
          type: "error",
          title: "Editor opening is unavailable.",
        });
        return;
      }
      const target = resolvePathLinkTarget(relativePath, props.cwd);
      void openInPreferredEditor(api, target).catch((error) => {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Unable to open file",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      });
    },
    [props.cwd],
  );

  const toggleDirectory = useCallback((path: string) => {
    setExpandedDirectories((current) => ({
      ...current,
      [path]: !(current[path] ?? false),
    }));
  }, []);

  const showSearchResults = activeTab === "files" && deferredSearchQuery.length > 0;
  const searchEntries = searchEntriesQuery.data?.entries ?? EMPTY_ENTRIES;

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 flex-col bg-card text-foreground",
        props.mode === "sidebar"
          ? "w-[clamp(20rem,24vw,28rem)] flex-none border-l border-border"
          : props.mode === "sheet"
            ? "w-full border-l border-border"
            : "w-full flex-1",
      )}
      aria-label="Codebase"
    >
      <header className="flex min-h-0 shrink-0 flex-col gap-3 border-b border-border/80 px-3 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/80 bg-background/70">
            <ListTreeIcon className="size-3.5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-foreground">Codebase</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground/80">
              {props.projectName ?? props.cwd ?? "No project selected"}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="shrink-0"
            aria-label="Close workspace sidebar"
            onClick={props.onClose}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-lg bg-background/70 p-1">
          <CodebaseTabButton
            label="All files"
            icon={ListTreeIcon}
            active={activeTab === "files"}
            onClick={() => setActiveTab("files")}
          />
          <CodebaseTabButton
            label={`Changes ${props.changedFiles.length}`}
            icon={GitBranchIcon}
            active={activeTab === "changes"}
            onClick={() => setActiveTab("changes")}
          />
          <CodebaseTabButton
            label="Checks"
            icon={CheckCircle2Icon}
            active={activeTab === "checks"}
            disabled
            onClick={() => setActiveTab("checks")}
          />
          <CodebaseTabButton
            label="Review"
            icon={EyeIcon}
            active={activeTab === "review"}
            disabled
            onClick={() => setActiveTab("review")}
          />
        </div>

        {activeTab === "files" ? (
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground/70" />
            <Input
              nativeInput
              size="sm"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search files..."
              className="bg-background/70 text-xs [&_input]:pl-7"
            />
          </div>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {!hasProject ? (
          <CodebaseEmptyState
            icon={ListTreeIcon}
            title="No project selected"
            description="Select a project thread to inspect its codebase."
          />
        ) : activeTab === "files" ? (
          showSearchResults ? (
            <SearchResults
              entries={searchEntries}
              isPending={searchEntriesQuery.isPending}
              isError={searchEntriesQuery.isError}
              truncated={searchEntriesQuery.data?.truncated ?? false}
              resolvedTheme={props.resolvedTheme}
              onOpenPath={openPath}
              onOpenDirectory={(path) => {
                setExpandedDirectories((current) => ({
                  ...current,
                  ...expandedAncestors(path),
                  [path]: true,
                }));
                setSearchQuery("");
              }}
            />
          ) : (
            <ProjectDirectoryContents
              environmentId={props.environmentId}
              cwd={props.cwd}
              parentPath={undefined}
              depth={0}
              expandedDirectories={expandedDirectories}
              resolvedTheme={props.resolvedTheme}
              onToggleDirectory={toggleDirectory}
              onOpenPath={openPath}
            />
          )
        ) : activeTab === "changes" ? (
          changedFileTree.length > 0 ? (
            <ChangedFilesTree
              nodes={changedFileTree}
              resolvedTheme={props.resolvedTheme}
              onOpenPath={openPath}
            />
          ) : (
            <CodebaseEmptyState
              icon={GitBranchIcon}
              title="No changes"
              description="This workspace has no working tree changes."
            />
          )
        ) : (
          <CodebaseEmptyState
            icon={activeTab === "checks" ? CheckCircle2Icon : EyeIcon}
            title={activeTab === "checks" ? "Checks unavailable" : "Review unavailable"}
            description="This view is a placeholder for a later version."
          />
        )}
      </div>
    </aside>
  );
});

function CodebaseTabButton(props: {
  label: string;
  icon: ComponentType<{ className?: string }>;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      disabled={props.disabled}
      className={cn(
        "flex min-w-0 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:pointer-events-none disabled:opacity-45",
        props.active && "bg-card text-foreground shadow-xs/5",
      )}
      onClick={props.onClick}
    >
      <Icon className="size-3 shrink-0" />
      <span className="truncate">{props.label}</span>
    </button>
  );
}

function ProjectDirectoryContents(props: {
  environmentId: EnvironmentId | null;
  cwd: string | null;
  parentPath: string | undefined;
  depth: number;
  expandedDirectories: Record<string, boolean>;
  resolvedTheme: "light" | "dark";
  onToggleDirectory: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const query = useQuery(
    projectListEntriesQueryOptions({
      environmentId: props.environmentId,
      cwd: props.cwd,
      ...(props.parentPath ? { parentPath: props.parentPath } : {}),
    }),
  );
  const entries = useMemo(
    () => sortProjectEntriesForTree(query.data?.entries ?? EMPTY_ENTRIES),
    [query.data?.entries],
  );

  if (query.isPending) {
    return <CodebaseLoadingRows depth={props.depth} />;
  }

  if (query.isError) {
    return props.depth === 0 ? (
      <CodebaseEmptyState
        icon={FileSearchIcon}
        title="Unable to load codebase"
        description="The workspace file tree could not be loaded."
      />
    ) : (
      <div
        className="py-1.5 pr-2 font-mono text-[11px] text-destructive/80"
        style={{ paddingLeft: `${8 + props.depth * 14}px` }}
      >
        Unable to load folder
      </div>
    );
  }

  if (entries.length === 0) {
    return props.depth === 0 ? (
      <CodebaseEmptyState
        icon={FileSearchIcon}
        title="No files found"
        description="No indexed files are available for this project."
      />
    ) : null;
  }

  return (
    <div className="space-y-0.5">
      {entries.map((entry) => (
        <ProjectEntryRow
          key={entry.path}
          entry={entry}
          depth={props.depth}
          expanded={props.expandedDirectories[entry.path] ?? false}
          expandedDirectories={props.expandedDirectories}
          resolvedTheme={props.resolvedTheme}
          environmentId={props.environmentId}
          cwd={props.cwd}
          onToggleDirectory={props.onToggleDirectory}
          onOpenPath={props.onOpenPath}
        />
      ))}
      {props.depth === 0 && query.data?.truncated ? (
        <div className="px-2 py-2 text-[11px] text-muted-foreground">
          File index truncated. Search may show more targeted results.
        </div>
      ) : null}
    </div>
  );
}

function ProjectEntryRow(props: {
  entry: ProjectEntry;
  depth: number;
  expanded: boolean;
  expandedDirectories: Record<string, boolean>;
  resolvedTheme: "light" | "dark";
  environmentId: EnvironmentId | null;
  cwd: string | null;
  onToggleDirectory: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const name = projectEntryName(props.entry);
  const leftPadding = 8 + props.depth * 14;

  if (props.entry.kind === "directory") {
    return (
      <div>
        <button
          type="button"
          className="group flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left hover:bg-background/80"
          style={{ paddingLeft: `${leftPadding}px` }}
          onClick={() => props.onToggleDirectory(props.entry.path)}
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground/70 transition-transform group-hover:text-foreground/80",
              props.expanded && "rotate-90",
            )}
          />
          {props.expanded ? (
            <FolderIcon className="size-3.5 shrink-0 text-muted-foreground/75" />
          ) : (
            <FolderClosedIcon className="size-3.5 shrink-0 text-muted-foreground/75" />
          )}
          <span className="truncate font-mono text-[11px] text-muted-foreground/90 group-hover:text-foreground/90">
            {name}
          </span>
        </button>
        {props.expanded ? (
          <ProjectDirectoryContents
            environmentId={props.environmentId}
            cwd={props.cwd}
            parentPath={props.entry.path}
            depth={props.depth + 1}
            expandedDirectories={props.expandedDirectories}
            resolvedTheme={props.resolvedTheme}
            onToggleDirectory={props.onToggleDirectory}
            onOpenPath={props.onOpenPath}
          />
        ) : null}
      </div>
    );
  }

  return (
    <button
      type="button"
      className="group flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left hover:bg-background/80"
      style={{ paddingLeft: `${leftPadding}px` }}
      onClick={() => props.onOpenPath(props.entry.path)}
    >
      <span aria-hidden="true" className="size-3.5 shrink-0" />
      <VscodeEntryIcon
        pathValue={props.entry.path}
        kind="file"
        theme={props.resolvedTheme}
        className="size-3.5"
      />
      <span className="truncate font-mono text-[11px] text-muted-foreground/80 group-hover:text-foreground/90">
        {name}
      </span>
    </button>
  );
}

function SearchResults(props: {
  entries: readonly ProjectEntry[];
  isPending: boolean;
  isError: boolean;
  truncated: boolean;
  resolvedTheme: "light" | "dark";
  onOpenPath: (path: string) => void;
  onOpenDirectory: (path: string) => void;
}) {
  if (props.isPending) {
    return <CodebaseLoadingRows depth={0} />;
  }

  if (props.isError) {
    return (
      <CodebaseEmptyState
        icon={FileSearchIcon}
        title="Search unavailable"
        description="The workspace search could not be loaded."
      />
    );
  }

  if (props.entries.length === 0) {
    return (
      <CodebaseEmptyState
        icon={SearchIcon}
        title="No matches"
        description="Try a different file or folder name."
      />
    );
  }

  return (
    <div className="space-y-0.5">
      {props.entries.map((entry) => (
        <button
          key={entry.path}
          type="button"
          className="group flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left hover:bg-background/80"
          onClick={() =>
            entry.kind === "directory"
              ? props.onOpenDirectory(entry.path)
              : props.onOpenPath(entry.path)
          }
        >
          <VscodeEntryIcon
            pathValue={entry.path}
            kind={entry.kind}
            theme={props.resolvedTheme}
            className="size-3.5"
          />
          <span className="truncate font-mono text-[11px] text-muted-foreground/85 group-hover:text-foreground/90">
            {entry.path}
          </span>
        </button>
      ))}
      {props.truncated ? (
        <div className="px-2 py-2 text-[11px] text-muted-foreground">Search results truncated.</div>
      ) : null}
    </div>
  );
}

function ChangedFilesTree(props: {
  nodes: readonly CodebaseTreeNode[];
  resolvedTheme: "light" | "dark";
  onOpenPath: (path: string) => void;
}) {
  const [expandedDirectories, setExpandedDirectories] = useState<Record<string, boolean>>({});
  const toggleDirectory = useCallback((path: string) => {
    setExpandedDirectories((current) => ({
      ...current,
      [path]: !(current[path] ?? true),
    }));
  }, []);

  return (
    <div className="space-y-0.5">
      {props.nodes.map((node) => (
        <ChangedFileNode
          key={node.path}
          node={node}
          depth={0}
          expandedDirectories={expandedDirectories}
          resolvedTheme={props.resolvedTheme}
          onToggleDirectory={toggleDirectory}
          onOpenPath={props.onOpenPath}
        />
      ))}
    </div>
  );
}

function ChangedFileNode(props: {
  node: CodebaseTreeNode;
  depth: number;
  expandedDirectories: Record<string, boolean>;
  resolvedTheme: "light" | "dark";
  onToggleDirectory: (path: string) => void;
  onOpenPath: (path: string) => void;
}) {
  const leftPadding = 8 + props.depth * 14;
  if (props.node.kind === "directory") {
    const expanded = props.expandedDirectories[props.node.path] ?? true;
    return (
      <div>
        <button
          type="button"
          className="group flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left hover:bg-background/80"
          style={{ paddingLeft: `${leftPadding}px` }}
          onClick={() => props.onToggleDirectory(props.node.path)}
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground/70 transition-transform group-hover:text-foreground/80",
              expanded && "rotate-90",
            )}
          />
          {expanded ? (
            <FolderIcon className="size-3.5 shrink-0 text-muted-foreground/75" />
          ) : (
            <FolderClosedIcon className="size-3.5 shrink-0 text-muted-foreground/75" />
          )}
          <span className="truncate font-mono text-[11px] text-muted-foreground/90 group-hover:text-foreground/90">
            {props.node.name}
          </span>
          {props.node.stat ? <CodebaseStatLabel stat={props.node.stat} /> : null}
        </button>
        {expanded ? (
          <div className="space-y-0.5">
            {props.node.children.map((child) => (
              <ChangedFileNode
                key={child.path}
                node={child}
                depth={props.depth + 1}
                expandedDirectories={props.expandedDirectories}
                resolvedTheme={props.resolvedTheme}
                onToggleDirectory={props.onToggleDirectory}
                onOpenPath={props.onOpenPath}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <button
      type="button"
      className="group flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left hover:bg-background/80"
      style={{ paddingLeft: `${leftPadding}px` }}
      onClick={() => props.onOpenPath(props.node.path)}
    >
      <span aria-hidden="true" className="size-3.5 shrink-0" />
      <VscodeEntryIcon
        pathValue={props.node.path}
        kind="file"
        theme={props.resolvedTheme}
        className="size-3.5"
      />
      <span className="truncate font-mono text-[11px] text-muted-foreground/80 group-hover:text-foreground/90">
        {props.node.name}
      </span>
      {props.node.stat ? <CodebaseStatLabel stat={props.node.stat} /> : null}
    </button>
  );
}

function CodebaseStatLabel(props: { stat: { insertions: number; deletions: number } }) {
  return (
    <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums">
      <DiffStatLabel additions={props.stat.insertions} deletions={props.stat.deletions} />
    </span>
  );
}

function CodebaseLoadingRows(props: { depth: number }) {
  return (
    <div className="space-y-1.5 py-1">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-2 pr-2"
          style={{ paddingLeft: `${8 + props.depth * 14}px` }}
        >
          <Skeleton className="size-3.5 shrink-0" />
          <Skeleton className={cn("h-3", index % 3 === 0 ? "w-24" : "w-36")} />
        </div>
      ))}
    </div>
  );
}

function CodebaseEmptyState(props: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  const Icon = props.icon;
  return (
    <div className="flex h-full min-h-64 flex-col items-center justify-center px-6 text-center">
      <div className="mb-3 flex size-9 items-center justify-center rounded-lg border border-border/80 bg-background/70">
        <Icon className="size-4 text-muted-foreground" />
      </div>
      <div className="text-sm font-medium text-foreground">{props.title}</div>
      <p className="mt-1 max-w-56 text-xs leading-5 text-muted-foreground">{props.description}</p>
    </div>
  );
}

function expandedAncestors(path: string): Record<string, boolean> {
  const parts = path.split("/").filter(Boolean);
  const entries: Record<string, boolean> = {};
  for (let index = 1; index < parts.length; index += 1) {
    entries[parts.slice(0, index).join("/")] = true;
  }
  return entries;
}
