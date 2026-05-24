import type {
  AtelierDevServer,
  AtelierDevServerDiscoverInput,
  AtelierDevServerDiscoverResult,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { ProcessRunner } from "../processRunner.ts";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "::", "*"]);
const MAX_DISCOVERED_SERVERS = 24;

interface ListenRecord {
  pid: number;
  command: string | null;
  host: string;
  port: number;
}

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function normalizeHost(value: string): string {
  return value
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
}

function originForHostPort(host: string, port: number): string {
  const normalizedHost = normalizeHost(host);
  const displayHost =
    normalizedHost === "::1" ? "[::1]" : normalizedHost === "localhost" ? "localhost" : "127.0.0.1";
  return `http://${displayHost}:${port}`;
}

function parseListenName(value: string): { host: string; port: number } | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const tcpTarget = trimmed.includes("->") ? (trimmed.split("->", 1)[0] ?? trimmed) : trimmed;
  const withoutProtocol = tcpTarget.replace(/^TCP\s+/i, "").trim();
  const bracketMatch = withoutProtocol.match(/^\[([^\]]+)\]:(\d+)$/);
  if (bracketMatch) {
    return { host: bracketMatch[1]!, port: Number(bracketMatch[2]) };
  }

  const match = withoutProtocol.match(/^(.+):(\d+)$/);
  if (!match) return null;
  const host = match[1]!.trim();
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) return null;
  return { host, port };
}

export function parseLsofListeningTcp(stdout: string): ListenRecord[] {
  const records: ListenRecord[] = [];
  let currentPid: number | null = null;
  let currentCommand: string | null = null;

  for (const rawLine of stdout.split(/\r?\n/g)) {
    const line = rawLine.trim();
    if (!line) continue;
    const tag = line[0];
    const value = line.slice(1);
    if (tag === "p") {
      const pid = Number(value);
      currentPid = Number.isInteger(pid) && pid > 0 ? pid : null;
      currentCommand = null;
      continue;
    }
    if (tag === "c") {
      currentCommand = value || null;
      continue;
    }
    if (tag !== "n" || currentPid === null) {
      continue;
    }
    const parsed = parseListenName(value);
    if (!parsed) continue;
    const normalizedHost = normalizeHost(parsed.host);
    if (!LOCAL_HOSTS.has(normalizedHost)) continue;
    records.push({
      pid: currentPid,
      command: currentCommand,
      host: normalizedHost,
      port: parsed.port,
    });
  }

  return records;
}

const realPathOrSelf = Effect.fn("atelier.realPathOrSelf")(function* (
  inputPath: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem | Path.Path> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fs
    .realPath(inputPath)
    .pipe(Effect.catch(() => Effect.succeed(path.resolve(inputPath))));
});

function pathMatchesTarget(path: Path.Path, processCwd: string, targetCwd: string): boolean {
  const relative = path.relative(targetCwd, processCwd);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

const readProcessCwd = Effect.fn("atelier.readProcessCwd")(function* (
  pid: number,
): Effect.fn.Return<string | null, never, ProcessRunner> {
  const processRunner = yield* ProcessRunner;
  const output = yield* processRunner
    .run({
      command: "lsof",
      args: ["-a", "-p", String(pid), "-d", "cwd", "-Fn"],
      timeout: "2 seconds",
      maxOutputBytes: 64 * 1024,
      outputMode: "truncate",
      timeoutBehavior: "timedOutResult",
    })
    .pipe(Effect.catch(() => Effect.succeed(null)));
  if (!output || output.code !== 0) return null;
  const cwd = output.stdout
    .split(/\r?\n/g)
    .map((line) => (line.startsWith("n") ? line.slice(1).trim() : ""))
    .find((line) => line.length > 0);
  return cwd ?? null;
});

const listListeningTcpServers = Effect.fn("atelier.listListeningTcpServers")(
  function* (): Effect.fn.Return<ListenRecord[], never, ProcessRunner> {
    const processRunner = yield* ProcessRunner;
    const output = yield* processRunner
      .run({
        command: "lsof",
        args: ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpfnc"],
        timeout: "3 seconds",
        maxOutputBytes: 1024 * 1024,
        outputMode: "truncate",
        timeoutBehavior: "timedOutResult",
      })
      .pipe(Effect.catch(() => Effect.succeed(null)));
    if (!output || output.code !== 0) return [];
    return parseLsofListeningTcp(output.stdout);
  },
);

export const discoverAtelierDevServers = Effect.fn("atelier.discoverDevServers")(function* (
  input: AtelierDevServerDiscoverInput,
): Effect.fn.Return<
  AtelierDevServerDiscoverResult,
  never,
  FileSystem.FileSystem | Path.Path | ProcessRunner
> {
  const path = yield* Path.Path;
  const targetCwd = yield* realPathOrSelf(input.worktreePath ?? input.cwd);
  const excludedOrigins = new Set(
    (input.excludeOrigins ?? []).flatMap((origin) => {
      const normalized = normalizeOrigin(origin);
      return normalized ? [normalized] : [];
    }),
  );
  const records = yield* listListeningTcpServers();
  const cwdByPid = new Map<number, string | null>();
  const discovered: AtelierDevServer[] = [];
  const seenOrigins = new Set<string>();

  for (const record of records) {
    if (!cwdByPid.has(record.pid)) {
      const cwd = yield* readProcessCwd(record.pid);
      cwdByPid.set(record.pid, cwd ? yield* realPathOrSelf(cwd) : null);
    }

    const processCwd = cwdByPid.get(record.pid);
    if (!processCwd || !pathMatchesTarget(path, processCwd, targetCwd)) continue;

    const origin = originForHostPort(record.host, record.port);
    if (excludedOrigins.has(origin) || seenOrigins.has(origin)) continue;

    discovered.push({
      origin,
      host: record.host,
      port: record.port,
      pid: record.pid,
      cwd: processCwd,
    });
    seenOrigins.add(origin);
    if (discovered.length >= MAX_DISCOVERED_SERVERS) break;
  }

  return { servers: discovered };
});
