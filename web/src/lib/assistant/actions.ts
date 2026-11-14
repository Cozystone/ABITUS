/**
 * What the assistant can do. The model chooses from this list and fills in the arguments; the server checks every
 * argument and carries the action out (lib/assistant/agent.ts). Pure: the vocabulary and its validation, so both can
 * be tested without a model.
 *
 * Nothing here can remove what the person kept, and nothing can keep a thing they did not write themself.
 */

export const VIEWS = {
  home: "/w/home",
  gallery: "/w/world?view=gallery",
  board: "/w/world?view=board",
  constellation: "/w/world?view=constellation",
  insights: "/w/world?view=insights",
  discover: "/w/discover",
  studio: "/w/studio",
  connect: "/w/connect",
  import: "/w/import",
  settings: "/w/settings",
} as const;
export type View = keyof typeof VIEWS;

export const SYNCABLE = ["youtube", "spotify", "applemusic", "pinterest"] as const;

export type Action =
  | { do: "keep"; items: string[] } // keep named things, each copied word for word from the message
  | { do: "note"; text: string } // keep a line of the person's own writing
  | { do: "find"; query: string } // look in the archive
  | { do: "near"; subject: string } // what touches one thing
  | { do: "lately" } // what they have been keeping and liking
  | { do: "quiet" } // what they have not looked at for a long time
  | { do: "trends" } // what has been rising and fading
  | { do: "open"; view: View } // go to a page
  | { do: "show"; item: string } // open one kept thing
  | { do: "board"; item: string } // put a kept thing on the board
  | { do: "like"; item: string } // record that they like a kept thing
  | { do: "discover"; unseen?: number } // look outside the archive
  | { do: "sync"; provider: (typeof SYNCABLE)[number] } // pull from a connected account
  | { do: "profile"; handle?: string; bio?: string; public?: boolean }; // their ABITUS ID

/** The same list, as the model reads it. */
export const TOOLS = `
keep      {"do":"keep","items":["<name>", ...]}        keep named things (films, songs, places, objects...). Each name MUST be copied exactly from the message.
note      {"do":"note","text":"<their words>"}          keep a thought or a line they wrote. Copied exactly from the message. Only when they ask to remember / write down / keep it.
find      {"do":"find","query":"<words>"}               look for something in their archive
near      {"do":"near","subject":"<a thing>"}           what in their archive goes with one thing
lately    {"do":"lately"}                               what they have been keeping and liking recently
quiet     {"do":"quiet"}                                what they kept long ago and have not looked at since
trends    {"do":"trends"}                               what has been growing and what has faded in what they keep
open      {"do":"open","view":"home|gallery|board|constellation|insights|discover|studio|connect|import|settings"}   go to a page
show      {"do":"show","item":"<a kept thing>"}         open one kept thing
board     {"do":"board","item":"<a kept thing>"}        put a kept thing on their board
like      {"do":"like","item":"<a kept thing>"}         record that they like a kept thing
discover  {"do":"discover","unseen":0.2}                find new things outside their archive (unseen: 0 to 0.4, how much of the unfamiliar to let in)
sync      {"do":"sync","provider":"youtube|spotify|applemusic|pinterest"}   pull the latest from a connected account
profile   {"do":"profile","handle":"<id>","bio":"<line>","public":true}     set their ABITUS ID, its line, or whether it is public
`.trim();

const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

/**
 * Check what the model returned against the vocabulary and against the person's own words. An action that does not
 * fit is dropped, never repaired: a name that is not in the message is not kept, an unknown page is not opened.
 */
export function validate(raw: unknown, message: string): Action[] {
  const hay = message.toLowerCase();
  const wrote = (s: string) => hay.includes(s.toLowerCase());
  const out: Action[] = [];
  for (const a of Array.isArray(raw) ? raw.slice(0, 4) : []) {
    if (!a || typeof a !== "object") continue;
    const x = a as Record<string, unknown>;
    switch (x.do) {
      case "keep": {
        const items = (Array.isArray(x.items) ? x.items : []).map((i) => str(i, 120)).filter((i): i is string => !!i && i.length >= 2 && wrote(i));
        if (items.length) out.push({ do: "keep", items: [...new Set(items)].slice(0, 12) });
        break;
      }
      case "note": {
        const text = str(x.text, 2000);
        if (text && wrote(text)) out.push({ do: "note", text });
        break;
      }
      case "find": {
        const query = str(x.query);
        if (query) out.push({ do: "find", query });
        break;
      }
      case "near": {
        const subject = str(x.subject);
        if (subject) out.push({ do: "near", subject });
        break;
      }
      case "lately":
      case "quiet":
      case "trends":
        out.push({ do: x.do });
        break;
      case "open":
        if (typeof x.view === "string" && x.view in VIEWS) out.push({ do: "open", view: x.view as View });
        break;
      case "show":
      case "board":
      case "like": {
        const item = str(x.item);
        if (item) out.push({ do: x.do, item });
        break;
      }
      case "discover": {
        const unseen = typeof x.unseen === "number" && x.unseen >= 0 && x.unseen <= 0.4 ? x.unseen : undefined;
        out.push({ do: "discover", unseen });
        break;
      }
      case "sync":
        if (typeof x.provider === "string" && (SYNCABLE as readonly string[]).includes(x.provider)) out.push({ do: "sync", provider: x.provider as (typeof SYNCABLE)[number] });
        break;
      case "profile": {
        const handle = str(x.handle, 24) ?? undefined;
        const bio = str(x.bio, 160) ?? undefined;
        const pub = typeof x.public === "boolean" ? x.public : undefined;
        // an ID or a line is only set to words the person wrote; a model cannot name them
        if ((handle && wrote(handle)) || (bio && wrote(bio)) || pub !== undefined) out.push({ do: "profile", handle: handle && wrote(handle) ? handle.toLowerCase() : undefined, bio: bio && wrote(bio) ? bio : undefined, public: pub });
        break;
      }
    }
  }
  return out;
}

/** Read the model's reply: {"say": "...", "actions": [...]}, with or without a code fence around it. */
export function parseDecision(text: string, message: string): { say: string; actions: Action[] } | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { say?: unknown; actions?: unknown };
    return { say: typeof j.say === "string" ? j.say.trim().slice(0, 400) : "", actions: validate(j.actions, message) };
  } catch {
    return null;
  }
}
