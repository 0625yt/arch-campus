import { createServer } from "node:http";

// Fixture-backed browser tests intercept their API calls. Return an immediate
// non-retryable response for server-side lookups that have no fixture.
createServer((request, response) => {
  const ready = request.url === "/healthz";
  response.writeHead(ready ? 200 : 404, { "Content-Type": "application/json" });
  response.end(ready ? '{"ok":true}' : '{"message":"Database unavailable in browser fixtures"}');
}).listen(54329, "127.0.0.1");
