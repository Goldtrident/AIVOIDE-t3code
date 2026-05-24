export function normalizeFrameUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

export function normalizeLoopbackFrameUrl(input: string): string | null {
  const normalized = normalizeFrameUrl(input);
  if (!normalized) return null;
  try {
    const url = new URL(normalized);
    if (!isLoopbackHostname(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeLoopbackOrigin(input: string): string | null {
  const normalized = normalizeLoopbackFrameUrl(input);
  if (!normalized) return null;
  try {
    return new URL(normalized).origin;
  } catch {
    return null;
  }
}

export function joinOriginAndPath(origin: string, pathInput: string): string | null {
  const trimmedPath = pathInput.trim() || "/";
  try {
    const originUrl = new URL(origin);
    if (!isLoopbackHostname(originUrl.hostname)) return null;
    const path = trimmedPath.startsWith("/") ? trimmedPath : `/${trimmedPath}`;
    return new URL(path, originUrl.origin).toString();
  } catch {
    return null;
  }
}

export function extractLoopbackOriginsFromText(text: string): string[] {
  const origins = new Set<string>();
  const urlPattern =
    /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?(?:\/[^\s<>"'`)]*)?/gi;
  for (const match of text.matchAll(urlPattern)) {
    const origin = normalizeLoopbackOrigin(match[0] ?? "");
    if (origin) {
      origins.add(origin);
    }
  }
  return [...origins];
}

export function displayFrameUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
}
