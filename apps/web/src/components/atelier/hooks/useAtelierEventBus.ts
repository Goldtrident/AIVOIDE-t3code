import { useEffect } from "react";

import { atelierEventBus, type AtelierEvent } from "../lib/atelierEventBus";

export function useAtelierEventBus(listener: (event: AtelierEvent) => void) {
  useEffect(() => atelierEventBus.subscribe(listener), [listener]);
}
