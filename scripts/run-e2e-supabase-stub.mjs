import { createServer } from "node:http";

// Fixture-backed browser tests intercept their API calls. Table reads on the
// server answer like the database of a student who has saved nothing yet.
// Everything else has no fixture and gets an immediate, non-retryable error.
createServer((request, response) => {
  const send = (status, body, headers = {}) => {
    response.writeHead(status, { "Content-Type": "application/json", ...headers });
    response.end(request.method === "HEAD" ? undefined : JSON.stringify(body));
  };
  const path = request.url ?? "";
  if (path === "/healthz") return send(200, { ok: true });

  const isTableRead =
    (request.method === "GET" || request.method === "HEAD") &&
    path.startsWith("/rest/v1/") &&
    !path.startsWith("/rest/v1/rpc/");
  if (!isTableRead) return send(404, { message: "Database unavailable in browser fixtures" });

  // `.single()` asks for one object, which an empty table cannot give.
  if (request.headers.accept?.includes("vnd.pgrst.object"))
    return send(406, { code: "PGRST116", message: "The result contains 0 rows", details: null });
  return send(200, [], { "Content-Range": "*/0" });
}).listen(54329, "127.0.0.1");
