/** The four perspectives of My World (plain module so both server and client code can import it). Labels come from i18n. */
import { t, type Locale } from "@/lib/i18n";

export const VIEWS = [{ id: "gallery" }, { id: "board" }, { id: "constellation" }, { id: "insights" }] as const;
export type ViewId = (typeof VIEWS)[number]["id"];

export function viewLabel(locale: Locale, id: ViewId): string {
  return t(locale, `view.${id}` as const);
}
export function viewPurpose(locale: Locale, id: ViewId): string {
  return t(locale, `view.${id}.purpose` as const);
}
