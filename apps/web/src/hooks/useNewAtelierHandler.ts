import type { ScopedProjectRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { type AtelierWorkspaceContext, useAtelierStore } from "../stores/atelierStore";

export function useNewAtelierHandler() {
  const router = useRouter();

  const handleNewAtelier = useCallback(
    async (projectRef: ScopedProjectRef, context?: AtelierWorkspaceContext): Promise<void> => {
      const atelierId = useAtelierStore.getState().createWorkspace(projectRef, context);
      await router.navigate({
        to: "/atelier/$atelierId",
        params: { atelierId },
      });
    },
    [router],
  );

  return { handleNewAtelier };
}
