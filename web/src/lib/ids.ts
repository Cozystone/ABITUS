import { randomUUID } from "node:crypto";

/** Prefixed, globally unique ids (e.g. `ent_…`). Prefix makes records self-describing in logs and URLs. */
export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "")}`;
}
