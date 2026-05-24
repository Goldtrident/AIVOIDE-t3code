import { displayFrameUrl } from "./frameUrl";

const TITLE_WORD_PATTERN = /[a-z0-9]+/gi;

function toTitleCase(input: string): string {
  const words = input.match(TITLE_WORD_PATTERN) ?? [];
  if (words.length === 0) return "";
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ");
}

export function suggestBranchFrameName(pathInput: string): string {
  const path = pathInput.trim() || "/";
  if (path === "/") return "Homepage";
  const segments = path.split("?")[0]?.split("#")[0]?.split("/").filter(Boolean);
  const lastSegment = segments?.at(-1) ?? "";
  return toTitleCase(lastSegment) || "Branch page";
}

export function suggestLocalhostFrameName(url: string): string {
  try {
    const parsed = new URL(url);
    const pathName = suggestBranchFrameName(parsed.pathname);
    if (pathName !== "Homepage") return pathName;
    return `Localhost ${parsed.port || parsed.hostname}`;
  } catch {
    return toTitleCase(displayFrameUrl(url)) || "Localhost";
  }
}
