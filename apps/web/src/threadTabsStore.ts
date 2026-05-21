import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

import type { DraftId } from "./composerDraftStore";

const THREAD_TABS_STORAGE_KEY = "t3code:thread-tabs:v1";
const MAX_OPEN_THREAD_TABS = 16;

export type ThreadTabTarget =
  | {
      kind: "server";
      environmentId: EnvironmentId;
      threadId: ThreadId;
    }
  | {
      kind: "draft";
      draftId: DraftId;
    };

interface ThreadTabsState {
  tabs: ThreadTabTarget[];
  openTab: (target: ThreadTabTarget) => void;
  closeTab: (targetKey: string) => void;
  pruneTabs: (targetKeys: ReadonlySet<string>) => void;
}

const noopStorage: StateStorage = {
  getItem: () => null,
  removeItem: () => undefined,
  setItem: () => undefined,
};

function createThreadTabsStorage(): StateStorage {
  return typeof window === "undefined" ? noopStorage : window.localStorage;
}

export function threadTabKey(target: ThreadTabTarget): string {
  switch (target.kind) {
    case "server":
      return `server:${target.environmentId}:${target.threadId}`;
    case "draft":
      return `draft:${target.draftId}`;
  }
}

function trimTabsToCapacity(tabs: ThreadTabTarget[]): ThreadTabTarget[] {
  return tabs.slice(-MAX_OPEN_THREAD_TABS);
}

export const useThreadTabsStore = create<ThreadTabsState>()(
  persist(
    (set) => ({
      tabs: [],
      openTab: (target) =>
        set((state) => {
          const targetKey = threadTabKey(target);
          if (state.tabs.some((tab) => threadTabKey(tab) === targetKey)) {
            return state;
          }
          return {
            tabs: trimTabsToCapacity([...state.tabs, target]),
          };
        }),
      closeTab: (targetKey) =>
        set((state) => ({
          tabs: state.tabs.filter((tab) => threadTabKey(tab) !== targetKey),
        })),
      pruneTabs: (targetKeys) =>
        set((state) => {
          const tabs = state.tabs.filter((tab) => targetKeys.has(threadTabKey(tab)));
          return tabs.length === state.tabs.length ? state : { tabs };
        }),
    }),
    {
      name: THREAD_TABS_STORAGE_KEY,
      partialize: (state) => ({ tabs: state.tabs }),
      storage: createJSONStorage(createThreadTabsStorage),
    },
  ),
);
