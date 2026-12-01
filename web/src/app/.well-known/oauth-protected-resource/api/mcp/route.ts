import { issuer, resource } from "@/lib/mcp/oauth";
export function GET() {
  return Response.json({ resource, authorization_servers: [issuer], scopes_supported: ["read"], bearer_methods_supported: ["header"] });
}
