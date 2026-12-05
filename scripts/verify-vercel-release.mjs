import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const productionHost = "https://arch-campus.vercel.app";
const recoveryRoute = "/api/admin/incidents/10000000-0000-4000-8000-000000000001/recover";

function vercel(...args) {
  return execFileSync("vercel", args, {
    encoding: "utf8",
    timeout: 240_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function inspect(target) {
  return JSON.parse(vercel("inspect", target, "--format=json"));
}

function response(deployment, route, curlOptions = []) {
  const result = vercel(
    "curl",
    route,
    "--deployment",
    deployment,
    "--",
    "--silent",
    "--show-error",
    "--max-time",
    "20",
    "--dump-header",
    "-",
    "--output",
    "/dev/null",
    ...curlOptions,
  );
  const headerBlocks = result.split(/\r?\n\r?\n/u);
  const finalHeaders = headerBlocks.findLast((block) => /^HTTP\//u.test(block.trim()));
  assert.ok(finalHeaders, `Missing HTTP response for ${route}`);
  const [statusLine, ...lines] = finalHeaders.trim().split(/\r?\n/u);
  const headers = new Headers();
  for (const line of lines) {
    const separator = line.indexOf(":");
    if (separator > 0) headers.append(line.slice(0, separator), line.slice(separator + 1).trim());
  }
  return { status: Number(statusLine.split(" ")[1]), headers };
}

function verify(deployment) {
  const home = response(deployment, "/");
  assert.equal(home.status, 200, "public landing");
  assert.match(home.headers.get("strict-transport-security") ?? "", /max-age=/u);
  assert.match(home.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/u);
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");

  const admin = response(deployment, "/admin/incidents");
  assert.ok([302, 303, 307, 308].includes(admin.status), "anonymous admin redirect");
  assert.equal(new URL(admin.headers.get("location") ?? "/", productionHost).pathname, "/login");
  assert.match(admin.headers.get("cache-control") ?? "", /no-store/u);

  const retry = response(deployment, recoveryRoute, [
    "--request",
    "POST",
    "--header",
    "Content-Type: application/json",
    "--data",
    "{}",
  ]);
  assert.equal(retry.status, 404, "anonymous recovery is denied");
  assert.match(retry.headers.get("cache-control") ?? "", /no-store/u);
  process.stdout.write("PASS public headers, admin cache, anonymous access and recovery\n");
}

try {
  const [, , candidateId, option, unexpected] = process.argv;
  assert.match(candidateId ?? "", /^dpl_[A-Za-z0-9]+$/u, "Use a Vercel deployment ID");
  assert.ok(!unexpected && (!option || option === "--promote"), "Expected only --promote");
  const baseline = inspect(productionHost);
  const candidate = inspect(candidateId);
  assert.equal(candidate.name, baseline.name, "Candidate must belong to the production project");
  assert.equal(candidate.contextName, baseline.contextName, "Candidate workspace mismatch");
  assert.equal(candidate.target, "production", "Build for production with --skip-domain first");
  assert.equal(candidate.readyState, "READY", "Candidate build is not ready");
  verify(candidateId);
  if (option === "--promote") {
    assert.equal(inspect(productionHost).id, baseline.id, "Production changed during verification");
    vercel("promote", candidateId, "--yes");
    assert.equal(inspect(productionHost).id, candidateId, "Check the Vercel rollout state");
    verify(productionHost);
    process.stdout.write(`Promoted ${candidateId}. Previous deployment ${baseline.id}.\n`);
  }
} catch (error) {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : "Vercel verification could not complete. Check the deployment and CLI session.",
  );
  process.exitCode = 1;
}
