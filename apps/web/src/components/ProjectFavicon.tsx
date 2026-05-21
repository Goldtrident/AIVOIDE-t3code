import type { EnvironmentId, RepositoryIdentity } from "@t3tools/contracts";
import { AppleIcon, FolderIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { resolveEnvironmentHttpUrl } from "../environments/runtime";

const loadedProjectFaviconSrcs = new Set<string>();

export function resolveGithubProjectImageSrc(
  repositoryIdentity: RepositoryIdentity | null | undefined,
): string | null {
  const owner = repositoryIdentity?.owner?.trim();
  if (repositoryIdentity?.provider?.toLowerCase() !== "github" || !owner) {
    return null;
  }

  return `https://github.com/${encodeURIComponent(owner)}.png?size=64`;
}

export function ProjectFavicon(input: {
  environmentId: EnvironmentId;
  cwd: string;
  repositoryIdentity?: RepositoryIdentity | null;
  source?: "local-favicon" | "repository-avatar";
  fallback?: "folder" | "apple";
  className?: string;
}) {
  const source = input.source ?? "local-favicon";
  const fallback = input.fallback ?? "folder";
  const src = (() => {
    if (source === "repository-avatar") {
      return resolveGithubProjectImageSrc(input.repositoryIdentity);
    }

    try {
      return resolveEnvironmentHttpUrl({
        environmentId: input.environmentId,
        pathname: "/api/project-favicon",
        searchParams: { cwd: input.cwd },
      });
    } catch {
      return null;
    }
  })();
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(() =>
    src && loadedProjectFaviconSrcs.has(src) ? "loaded" : "loading",
  );

  useEffect(() => {
    setStatus(src && loadedProjectFaviconSrcs.has(src) ? "loaded" : "loading");
  }, [src]);

  const fallbackIcon =
    fallback === "apple" ? (
      <AppleIcon className={`size-3.5 shrink-0 fill-current text-white ${input.className ?? ""}`} />
    ) : (
      <FolderIcon
        className={`size-3.5 shrink-0 text-muted-foreground/50 ${input.className ?? ""}`}
      />
    );

  if (!src) {
    return fallbackIcon;
  }

  return (
    <>
      {status !== "loaded" ? fallbackIcon : null}
      <img
        src={src}
        alt=""
        className={`size-3.5 shrink-0 ${
          source === "repository-avatar" ? "rounded-full object-cover" : "rounded-sm object-contain"
        } ${status === "loaded" ? "" : "hidden"} ${input.className ?? ""}`}
        onLoad={() => {
          loadedProjectFaviconSrcs.add(src);
          setStatus("loaded");
        }}
        onError={() => setStatus("error")}
      />
    </>
  );
}
