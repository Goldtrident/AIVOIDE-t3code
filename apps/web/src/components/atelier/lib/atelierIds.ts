import * as Schema from "effect/Schema";

import { randomUUID } from "../../../lib/utils";

export const AtelierId = Schema.String.pipe(Schema.brand("AtelierId"));
export type AtelierId = typeof AtelierId.Type;

export const FrameId = Schema.String.pipe(Schema.brand("FrameId"));
export type FrameId = typeof FrameId.Type;

export const newAtelierId = (): AtelierId => AtelierId.make(randomUUID());
export const newFrameId = (): FrameId => FrameId.make(randomUUID());
