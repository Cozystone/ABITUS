/** The four perspectives of My World (plain module so both server and client code can import it). */
export const VIEWS = [
  { id: "gallery", label: "Gallery", purpose: "What I collect" },
  { id: "board", label: "Board", purpose: "How I connect things" },
  { id: "constellation", label: "Constellation", purpose: "Why things connect" },
  { id: "insights", label: "Insights", purpose: "What I am discovering" },
] as const;
export type ViewId = (typeof VIEWS)[number]["id"];
