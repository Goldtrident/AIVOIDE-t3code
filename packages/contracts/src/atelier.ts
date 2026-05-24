import * as Schema from "effect/Schema";

import { EnvironmentId, PositiveInt, TrimmedNonEmptyString, TrimmedString } from "./baseSchemas.ts";

export const AtelierDevServerDiscoverInput = Schema.Struct({
  environmentId: EnvironmentId,
  cwd: TrimmedNonEmptyString,
  worktreePath: Schema.optional(Schema.NullOr(TrimmedNonEmptyString)),
  excludeOrigins: Schema.optional(Schema.Array(TrimmedString)),
});
export type AtelierDevServerDiscoverInput = typeof AtelierDevServerDiscoverInput.Type;

export const AtelierDevServer = Schema.Struct({
  origin: TrimmedNonEmptyString,
  host: TrimmedNonEmptyString,
  port: PositiveInt,
  pid: PositiveInt,
  cwd: TrimmedNonEmptyString,
});
export type AtelierDevServer = typeof AtelierDevServer.Type;

export const AtelierDevServerDiscoverResult = Schema.Struct({
  servers: Schema.Array(AtelierDevServer),
});
export type AtelierDevServerDiscoverResult = typeof AtelierDevServerDiscoverResult.Type;
