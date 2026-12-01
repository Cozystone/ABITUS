import { expect, test } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { login } from "./helpers";

test("ChatGPT consent grants one revocable read-only connection", async ({ page }) => {
  const metadata = await (await page.request.get("/.well-known/oauth-protected-resource/api/mcp")).json();
  const issuer = metadata.authorization_servers[0];
  const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
  const verifier = randomBytes(32).toString("base64url");
  const form = { client_id: "abitus-chatgpt", redirect_uri: redirect, resource: metadata.resource };
  const auth = new URLSearchParams({ ...form, state: "test-state", scope: "read", response_type: "code",
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url") });
  await login(page);
  await page.route(redirect + "**", route => route.fulfill({ body: "Callback received" }));
  await page.goto("/oauth/authorize?" + auth);
  await page.getByRole("button", {name:"읽기 허용"}).click();
  await page.waitForURL(redirect + "**");
  const params = new URL(page.url()).searchParams;
  expect(params.get("iss")).toBe(issuer);
  expect(params.get("state")).toBe("test-state");
  const grant = { ...form, grant_type: "authorization_code", code: params.get("code")!, code_verifier: verifier };
  const exchange = () => page.request.post("/oauth/token", {form: grant});
  const result = await exchange();
  expect(result.status()).toBe(200);
  const token = (await result.json()).access_token;
  expect((await exchange()).status()).toBe(400);
  const list = () => page.request.post("/api/mcp", { headers: {Authorization: "Bearer " + token}, data:{jsonrpc:"2.0",id:1,method:"tools/list"} });
  const tools = await (await list()).json();
  expect(tools.result.tools).toHaveLength(4);
  const tokens = await (await page.request.get("/api/ai-tokens")).json();
  const fresh = tokens.tokens.find((t: {name:string;revokedAt:string|null}) => t.name === "ChatGPT" && !t.revokedAt);
  await page.request.delete("/api/ai-tokens?id=" + encodeURIComponent(fresh.id));
  expect((await list()).status()).toBe(401);
});
