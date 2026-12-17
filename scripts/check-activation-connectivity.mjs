// Node 22+: anonymous empty-body probes only. Never accepts tokens or credentials.
import { lookup, Resolver } from "node:dns/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    backend: { type: "string", default: "http://localhost:8080/api" },
    frontend: { type: "string", default: "http://localhost:3000" },
    "public-dns": { type: "boolean", default: false },
  },
});
function validated(value, backend) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (backend
      ? url.pathname.replace(/\/$/, "") !== "/api"
      : url.pathname !== "/") ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw new Error(
      "Use an HTTPS backend ending in /api and a frontend origin; HTTP is allowed only for loopback. No credentials, query or fragment.",
    );
  return url;
}
function errorCode(error) {
  const code = error?.cause?.code ?? error?.code ?? error?.name;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,60}$/.test(code)
    ? code
    : "CONNECTION_FAILURE";
}
function output(value) {
  console.log(JSON.stringify(value));
}
async function dnsProbe(url) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  try {
    output({
      host,
      resolver: "system",
      addresses: await lookup(host, { all: true }),
    });
  } catch (error) {
    output({ host, resolver: "system", error: errorCode(error) });
  }
  if (
    values["public-dns"] &&
    !["localhost", "127.0.0.1", "::1"].includes(host)
  ) {
    for (const server of ["1.1.1.1", "8.8.8.8"]) {
      const resolver = new Resolver({ timeout: 2500, tries: 1 });
      resolver.setServers([server]);
      try {
        output({
          host,
          resolver: server,
          addresses: await resolver.resolve4(host),
        });
      } catch (error) {
        output({ host, resolver: server, error: errorCode(error) });
      }
    }
  }
}
async function probe(url, target, method) {
  try {
    const response = await fetch(url, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
      headers: { "Content-Type": "application/json", "X-Auth-Request": "1" },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
    let body;
    try {
      body = await response.json();
    } catch {
      /* HTML gateway response. */
    }
    output({
      target,
      method,
      status: response.status,
      errorCode:
        typeof body?.errorCode === "string" &&
        /^[A-Z0-9_]{1,60}$/.test(body.errorCode)
          ? body.errorCode
          : undefined,
    });
  } catch (error) {
    output({ target, method, error: errorCode(error) });
  }
}
try {
  const backend = validated(values.backend, true);
  const frontend = validated(values.frontend, false);
  await dnsProbe(backend);
  await probe(
    new URL(backend.href.replace(/\/$/, "") + "/v1/health"),
    "backend-health",
    "GET",
  );
  await probe(
    new URL(backend.href.replace(/\/$/, "") + "/auth/password-setup"),
    "backend-setup-empty",
    "POST",
  );
  await probe(
    new URL("/api/backend/auth/password-setup", frontend),
    "frontend-setup-empty",
    "POST",
  );
} catch {
  console.error(
    "Invalid arguments. Use --backend https://your-backend-host/api --frontend https://your-frontend-host [--public-dns]. No credentials or token URLs.",
  );
  process.exitCode = 1;
}
