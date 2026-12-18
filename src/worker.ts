/**
 * Cloudflare Workers entry for the hosted MCP endpoint. Deploy with
 * `npx wrangler deploy` from the repository root (see wrangler.toml and
 * docs/connector.md). Not part of the npm package.
 */
import { handleRequest } from "./remote.js";

export default {
  fetch(req: Request): Promise<Response> {
    return handleRequest(req);
  },
};
