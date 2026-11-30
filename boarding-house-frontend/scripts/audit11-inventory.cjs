/* eslint-disable @typescript-eslint/no-require-imports */
// Static inventory is explicitly not execution evidence. Dynamic expressions remain marked unresolved.
const fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript");
const root = path.resolve(__dirname, "../.."),
  front = path.join(root, "boarding-house-frontend"),
  back = path.join(root, "boarding-house-backend/src/main/java"),
  out = path.join(root, "docs/qa/audit11");
fs.mkdirSync(out, { recursive: true });
function walk(p, filter) {
  return fs
    .readdirSync(p, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? walk(path.join(p, e.name), filter)
        : filter(e.name)
          ? [path.join(p, e.name)]
          : [],
    );
}
const files = walk(path.join(front, "src"), (n) => /\.tsx?$/.test(n));
const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.Preserve,
    baseUrl: front,
    paths: { "@/*": ["src/*"] },
    skipLibCheck: true,
  }),
  checker = program.getTypeChecker();
const relative = (p) => path.relative(root, p).replaceAll("\\", "/");
function strings(n, depth = 0) {
  if (!n || depth > 9) return [];
  if (ts.isStringLiteralLike(n)) return [n.text];
  if (ts.isParenthesizedExpression(n)) return strings(n.expression, depth + 1);
  if (ts.isConditionalExpression(n))
    return [
      ...strings(n.whenTrue, depth + 1),
      ...strings(n.whenFalse, depth + 1),
    ];
  if (ts.isTemplateExpression(n)) {
    let values = [n.head.text];
    for (const s of n.templateSpans) {
      const parts = strings(s.expression, depth + 1);
      values = values.flatMap((v) =>
        (parts.length
          ? parts
          : ["{" + s.expression.getText().replace(/[{}]/g, "") + "}"]
        ).map((p) => v + p + s.literal.text),
      );
      if (values.length > 80) return [];
    }
    return values;
  }
  if (
    ts.isBinaryExpression(n) &&
    n.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    return strings(n.left, depth + 1).flatMap((a) =>
      strings(n.right, depth + 1).map((b) => a + b),
    );
  }
  const type = checker.getTypeAtLocation(n);
  if (type.isUnion()) {
    const result = type.types
      .filter((t) => t.isStringLiteral())
      .map((t) => t.value);
    if (result.length === type.types.length) return result;
  }
  if (type.isStringLiteral()) return [type.value];
  if (ts.isIdentifier(n)) {
    const symbol = checker.getSymbolAtLocation(n);
    const d = symbol?.valueDeclaration;
    if (d && ts.isVariableDeclaration(d) && d.initializer)
      return strings(d.initializer, depth + 1);
  }
  return [];
}
const routes = files
  .filter((f) => /[/\\]page\.tsx?$/.test(f))
  .map((file) => ({
    file: relative(file),
    path:
      "/" +
      path
        .relative(path.join(front, "src/app"), path.dirname(file))
        .split(path.sep)
        .filter((x) => x && !x.startsWith("(") && !x.startsWith("@"))
        .map((x) =>
          x
            .replace(/^\[\[?\.\.\.(.+?)\]\]?$/, "{$1...}")
            .replace(/^\[(.+)\]$/, "{$1}"),
        )
        .join("/"),
    status: "SOURCE_EXISTS_NOT_EXECUTED",
  }));
const normalize = (s) => s.replace(/[?#].*$/, "").replace(/\/+$/, "") || "/";
function pattern(s) {
  return new RegExp(
    "^" +
      normalize(s)
        .split(/(\{[^}]+\}|\*\*)/)
        .map((p) =>
          p.startsWith("{")
            ? p.endsWith("...}")
              ? ".*"
              : "[^/]+"
            : p === "**"
              ? ".*"
              : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        )
        .join("") +
      "$",
  );
}
const controllerFiles = walk(back, (n) => /Controller\.java$/.test(n));
const handlers = [];
function paths(args) {
  const named = args.match(/(?:value|path)\s*=\s*(\{[^}]*\}|"[^"]*")/);
  const area = named ? named[1] : /^(?:\s*"|\s*\{)/.test(args) ? args : "";
  return [...area.matchAll(/"([^"]*)"/g)]
    .map((m) => m[1])
    .filter((x) => !x || x.startsWith("/"));
}
for (const file of controllerFiles) {
  const source = fs.readFileSync(file, "utf8"),
    head = source.slice(0, source.indexOf("public class"));
  const classMap = head.match(/@RequestMapping\(([^)]*)\)/);
  const bases = classMap
    ? paths(classMap[1]).length
      ? paths(classMap[1])
      : [""]
    : [""];
  const re =
    /@(Get|Post|Put|Patch|Delete)Mapping(?:\(([^)]*)\))?\s*public\s+([\w<>?,.\s\[\]]+?)\s*(\w+)\(([\s\S]*?)\)\s*(?:throws\s+[\w.,\s]+)?\{/g;
  let m;
  while ((m = re.exec(source))) {
    for (const base of bases)
      for (const suffix of paths(m[2] || "").length ? paths(m[2] || "") : [""])
        handlers.push({
          method: m[1].toUpperCase(),
          path: normalize(base + suffix),
          controller: path.basename(file, ".java"),
          handler: m[4],
          returnType: m[3].trim(),
          parameters: m[5].replace(/\s+/g, " "),
          file: relative(file),
          authorization: "Spring Security + service guard; see source",
          status: "SOURCE_MAPPING_NOT_EXECUTED",
        });
  }
}
const security = fs.readFileSync(
    path.join(back, "com/thangit/boardinghouse/config/SecurityConfig.java"),
    "utf8",
  ),
  guards = [];
for (const m of security.matchAll(
  /\.requestMatchers\(([\s\S]*?)\)\s*\.(hasAnyRole|hasRole|permitAll|authenticated)\(([^)]*)\)/g,
)) {
  guards.push({
    method: m[1].match(/HttpMethod\.(\w+)/)?.[1],
    paths: [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]),
    roles:
      m[2] === "permitAll"
        ? "PUBLIC"
        : m[2] === "authenticated"
          ? "AUTHENTICATED"
          : [...m[3].matchAll(/"([^"]+)"/g)].map((x) => x[1]).join(","),
  });
}
for (const h of handlers) {
  const g = guards.find(
    (g) =>
      (!g.method || g.method === h.method) &&
      g.paths.some((p) => pattern(p).test(h.path)),
  );
  h.authorization =
    (g?.roles || "AUTHENTICATED") + "; service scope/capabilities still apply";
}
const calls = [],
  links = [],
  buttons = [];
for (const file of files) {
  const source = program.getSourceFile(file);
  if (!source) continue;
  const loc = (n) =>
    source.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  function visit(n) {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const method = n.expression.name.text,
        receiver = n.expression.expression.getText();
      if (
        ["get", "post", "put", "patch", "delete"].includes(method) &&
        /(apiClient|axios|client|http|api)\b/i.test(receiver)
      ) {
        let urls = strings(n.arguments[0]);
        if (!urls.length) urls = [n.arguments[0]?.getText() || ""];
        for (let url of urls) {
          const resolved = url.startsWith("/") && !url.includes("${");
          const endpoint = resolved
            ? normalize(url.startsWith("/api/") ? url : "/api" + url)
            : url;
          const matches = resolved
            ? handlers.filter(
                (h) =>
                  h.method === method.toUpperCase() &&
                  (pattern(h.path).test(endpoint) ||
                    pattern(endpoint).test(h.path)),
              )
            : [];
          calls.push({
            frontend: relative(file),
            line: loc(n),
            client: receiver,
            method: method.toUpperCase(),
            url: endpoint,
            expression: n.arguments[0]?.getText(),
            arguments: n.arguments
              .slice(1)
              .map((a) => a.getText().replace(/\s+/g, " ").slice(0, 600)),
            handlers: matches.map((h) => h.controller + "." + h.handler),
            requestResponse: matches.map((h) => ({
              parameters: h.parameters,
              response: h.returnType,
              authorization: h.authorization,
            })),
            status: !resolved
              ? "UNRESOLVED_DYNAMIC"
              : matches.length
                ? "STATIC_MATCH_NOT_EXECUTED"
                : "NO_STATIC_MATCH_REVIEW",
          });
        }
      }
      if (["push", "replace"].includes(method) && /router/i.test(receiver))
        for (const href of strings(n.arguments[0])) addLink(n, href);
    }
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n.tagName.getText();
      if (tag === "button")
        buttons.push({
          file: relative(file),
          line: loc(n),
          attributes: n.attributes.getText().replace(/\s+/g, " ").slice(0, 250),
          status: "REQUIRES_BEHAVIOR_CHECK",
        });
      for (const a of n.attributes.properties) {
        if (
          ts.isJsxAttribute(a) &&
          a.name.getText() === "href" &&
          a.initializer
        ) {
          const expr = ts.isJsxExpression(a.initializer)
            ? a.initializer.expression
            : a.initializer;
          for (const href of strings(expr)) addLink(n, href);
        }
      }
    }
    ts.forEachChild(n, visit);
  }
  function addLink(n, href) {
    if (
      !href.startsWith("/") ||
      href.startsWith("/api/") ||
      (href.includes("{") && href.includes("..."))
    )
      return;
    links.push({
      file: relative(file),
      line: loc(n),
      href,
      routeExists: routes.some(
        (r) =>
          pattern(r.path).test(normalize(href)) || pattern(href).test(r.path),
      ),
      status: routes.some(
        (r) =>
          pattern(r.path).test(normalize(href)) || pattern(href).test(r.path),
      )
        ? "STATIC_MATCH_NOT_EXECUTED"
        : "BROKEN_ROUTE_CANDIDATE",
    });
  }
  visit(source);
}
for (const [name, data] of Object.entries({
  routes,
  handlers,
  "api-mapping": calls,
  links,
  buttons,
}))
  fs.writeFileSync(
    path.join(out, name + ".json"),
    JSON.stringify(data, null, 2),
  );
const esc = (s) =>
  String(s ?? "")
    .replaceAll("|", "\\|")
    .replace(/[\r\n]/g, " ");
fs.writeFileSync(
  path.join(out, "API-MAPPING.md"),
  "# Static API mapping — execution is recorded separately\n\n| Frontend | Method / URL | Backend handler | DTO / parameters / response | Authorization | Status |\n|---|---|---|---|---|---|\n" +
    calls
      .map(
        (c) =>
          "| " +
          esc(c.frontend + ":" + c.line) +
          " | " +
          esc(c.method + " " + c.url) +
          " | " +
          esc(c.handlers.join(", ")) +
          " | " +
          esc(
            c.requestResponse
              .map((d) => d.parameters + " → " + d.response)
              .join("; "),
          ) +
          " | " +
          esc(c.requestResponse.map((d) => d.authorization).join("; ")) +
          " | " +
          c.status +
          " |",
      )
      .join("\n") +
    "\n",
);
console.log(
  JSON.stringify({
    routes: routes.length,
    handlers: handlers.length,
    apiCalls: calls.length,
    unresolved: calls.filter((c) => c.status === "UNRESOLVED_DYNAMIC").length,
    unmatched: calls.filter((c) => c.status === "NO_STATIC_MATCH_REVIEW")
      .length,
    brokenLinkCandidates: links.filter((l) => !l.routeExists).length,
    buttons: buttons.length,
  }),
);
