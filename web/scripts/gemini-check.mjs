/** One call to the assistant's Gemini model with the key from .env.development.local. Prints the answer, never the key. */
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.development.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const model = process.argv[2] ?? env.MOTIVE_ASSISTANT_MODEL;
const t0 = Date.now();
const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
  body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "한 문장으로 인사해줘." }] }], generationConfig: { maxOutputTokens: 1024 } }),
  signal: AbortSignal.timeout(45000),
});
const j = await r.json();
console.log(r.status, `${Date.now() - t0}ms`, j.error ? `${j.error.status}: ${String(j.error.message).slice(0, 240)}` : `${j.modelVersion} → ${j.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").slice(0, 80)}`);
