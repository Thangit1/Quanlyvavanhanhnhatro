import { randomUUID } from "node:crypto";

// Read only allowlisted error identifiers, never exception messages/stack/URLs.
function connectionFailure(error: unknown) {
  const codes = new Set<string>();
  let current: unknown = error;
  for (let i = 0; i < 6 && current && typeof current === "object"; i++) {
    const item = current as { code?: unknown; name?: unknown; cause?: unknown };
    if (typeof item.code === "string") codes.add(item.code);
    if (typeof item.name === "string") codes.add(item.name);
    current = item.cause;
  }
  if (["ENOTFOUND", "EAI_AGAIN"].some((code) => codes.has(code)))
    return {
      code: "BACKEND_DNS_ERROR",
      status: 502,
      message:
        "Không phân giải được địa chỉ backend. Vui lòng báo quản trị kiểm tra DNS và địa chỉ Tunnel.",
    };
  if (
    [
      "TimeoutError",
      "AbortError",
      "ETIMEDOUT",
      "UND_ERR_CONNECT_TIMEOUT",
      "UND_ERR_HEADERS_TIMEOUT",
      "UND_ERR_BODY_TIMEOUT",
    ].some((code) => codes.has(code))
  )
    return {
      code: "BACKEND_TIMEOUT",
      status: 504,
      message:
        "Kết nối backend quá thời gian chờ. Chưa xác định thao tác đã hoàn tất; không gửi lại liên tục.",
    };
  if (
    [
      "CERT_HAS_EXPIRED",
      "CERT_NOT_YET_VALID",
      "DEPTH_ZERO_SELF_SIGNED_CERT",
      "SELF_SIGNED_CERT_IN_CHAIN",
      "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
      "ERR_TLS_CERT_ALTNAME_INVALID",
      "ERR_SSL_WRONG_VERSION_NUMBER",
      "ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR",
    ].some((code) => codes.has(code))
  )
    return {
      code: "BACKEND_TLS_ERROR",
      status: 502,
      message:
        "Không thể xác thực kết nối HTTPS tới backend. Vui lòng báo quản trị kiểm tra chứng chỉ TLS.",
    };
  return {
    code: "BACKEND_UNREACHABLE",
    status: 502,
    message: "Không thể kết nối từ proxy đến backend. Vui lòng thử lại sau.",
  };
}

/**
 * Origin công khai được tin cậy thêm (server-only), cách nhau dấu phẩy. Cần khi chạy sau tunnel/reverse proxy:
 * trình duyệt gửi Origin https://<tên miền công khai> còn request.url là địa chỉ nội bộ http://...
 */
function allowedOrigins() {
  return (process.env.AUTH_PROXY_ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter((value) => /^https?:\/\/[^/]+$/.test(value));
}

/** Optional same-origin BFF. The upstream is server configuration, never user input. */
export async function proxyBackend(
  request: Request,
  path: string[],
): Promise<Response> {
  const requestId = randomUUID();
  const failure = (status: number, errorCode: string, message: string) =>
    Response.json(
      { success: false, errorCode, message },
      {
        status,
        headers: { "Cache-Control": "no-store", "X-Request-Id": requestId },
      },
    );
  const diagnostic = (reason: string, upstream?: URL, status?: number) => {
    console.error("backend_proxy_failure", {
      requestId,
      reason,
      // Never include request URL/path/query, headers, body or exception text.
      upstreamHost: upstream?.host,
      upstreamProtocol: upstream?.protocol,
      upstreamStatus: status,
    });
  };
  const configured = process.env.AUTH_PROXY_BACKEND_URL;
  if (!configured) {
    diagnostic("CONFIG_MISSING");
    return failure(
      503,
      "AUTH_PROXY_UNAVAILABLE",
      "Proxy đăng nhập chưa được cấu hình.",
    );
  }
  let base: URL;
  try {
    base = new URL(configured);
    if (
      base.username ||
      base.password ||
      base.search ||
      base.hash ||
      base.pathname.replace(/\/$/, "") !== "/api" ||
      !(
        base.protocol === "https:" ||
        (base.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
      )
    )
      throw new Error();
  } catch {
    diagnostic("CONFIG_INVALID");
    return failure(
      503,
      "AUTH_PROXY_UNAVAILABLE",
      "Cấu hình backend proxy không hợp lệ.",
    );
  }
  if (
    !path.length ||
    path.some((segment) => !/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(segment))
  )
    return failure(400, "INVALID_PROXY_PATH", "Đường dẫn không hợp lệ.");
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  const origin = request.headers.get("origin");
  if (
    unsafe &&
    (request.headers.get("X-Auth-Request") !== "1" ||
      (origin &&
        origin !== new URL(request.url).origin &&
        !allowedOrigins().includes(origin)))
  )
    return failure(
      403,
      "CSRF_REJECTED",
      "Yêu cầu không hợp lệ. Vui lòng tải lại trang.",
    );
  const target = new URL(base.href.replace(/\/$/, "") + "/" + path.join("/"));
  target.search = new URL(request.url).search;
  const headers = new Headers();
  for (const key of [
    "authorization",
    "content-type",
    "accept",
    "idempotency-key",
    "x-auth-request",
    "origin",
    "user-agent",
  ])
    if (request.headers.has(key)) headers.set(key, request.headers.get(key)!);
  const cookieName = process.env.AUTH_PROXY_COOKIE_NAME || "refresh_token";
  if (!/^[A-Za-z0-9_-]+$/.test(cookieName))
    return failure(
      503,
      "AUTH_PROXY_UNAVAILABLE",
      "Tên cookie proxy không hợp lệ.",
    );
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(cookieName + "="));
  if (cookie) headers.set("cookie", cookie);
  // Do not forward arbitrary cookies, host, forwarding headers or Cloudflare client IP assertions.
  try {
    if (Number(request.headers.get("content-length")) > 60 * 1024 * 1024)
      return failure(
        413,
        "FILE_TOO_LARGE",
        "Nội dung vượt quá giới hạn proxy.",
      );
    const body = unsafe ? await request.arrayBuffer() : undefined;
    if (body && body.byteLength > 60 * 1024 * 1024)
      return failure(
        413,
        "FILE_TOO_LARGE",
        "Nội dung vượt quá giới hạn proxy.",
      );
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    // Cloudflare gateway failures are infrastructure errors, not token errors.
    // Do not return its HTML page (which may contain request details).
    if (
      upstream.headers.get("server")?.toLowerCase() === "cloudflare" &&
      [502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530].includes(
        upstream.status,
      ) &&
      !upstream.headers.get("content-type")?.includes("application/json")
    ) {
      diagnostic("BACKEND_TUNNEL_UNAVAILABLE", base, upstream.status);
      await upstream.body?.cancel();
      return failure(
        502,
        "BACKEND_TUNNEL_UNAVAILABLE",
        "Cổng Cloudflare tới backend không khả dụng. Vui lòng báo quản trị kiểm tra Tunnel và backend.",
      );
    }
    // Never follow an upstream redirect or forward credentials to another host.
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel();
      return failure(
        502,
        "BACKEND_REDIRECT_REJECTED",
        "Backend trả về chuyển hướng không hợp lệ.",
      );
    }
    const outgoing = new Headers({
      "Cache-Control": "no-store",
      Pragma: "no-cache",
    });
    for (const key of [
      "content-type",
      "content-disposition",
      "x-file-size",
      "x-content-type-options",
      "retry-after",
      "allow",
      "x-request-id",
    ])
      if (upstream.headers.has(key))
        outgoing.set(key, upstream.headers.get(key)!);
    for (const value of upstream.headers.getSetCookie()) {
      if (!value.startsWith(cookieName + "=")) continue;
      // Browser stores a host-only cookie on Vercel; preserve HttpOnly/Secure/SameSite/expiry.
      const rewritten = value
        .replace(/;\s*Domain=[^;]*/gi, "")
        .replace(/;\s*Path=[^;]*/gi, "; Path=/api/backend/auth");
      outgoing.append(
        "Set-Cookie",
        /;\s*Path=/i.test(rewritten)
          ? rewritten
          : rewritten + "; Path=/api/backend/auth",
      );
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: outgoing,
    });
  } catch (error) {
    const issue = connectionFailure(error);
    diagnostic(issue.code, base);
    return failure(issue.status, issue.code, issue.message);
  }
}
