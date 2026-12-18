/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  React = require("react");
function load(file, resolve) {
  const source = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../src", file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const m = { exports: {} };
  new Function("require", "module", "exports", source)(resolve, m, m.exports);
  return m.exports;
}
function nodes(n) {
  if (!n || typeof n !== "object") return [];
  if (Array.isArray(n)) return n.flatMap(nodes);
  return [n, ...nodes(n.props?.children)];
}
function text(n) {
  if (Array.isArray(n)) return n.map(text).join("");
  return n == null || typeof n === "boolean"
    ? ""
    : typeof n === "object"
      ? text(n.props?.children)
      : String(n);
}
const tick = () => new Promise((r) => setImmediate(r));
const stub = () => null;
function harness({ initial = [], wait, fail = false } = {}) {
  const state = [],
    effects = [],
    calls = [],
    busy = [];
  let cursor = 0,
    files = initial,
    tree;
  const hooks = {
    ...React,
    useState(value) {
      const i = cursor++;
      if (!(i in state))
        state[i] = typeof value === "function" ? value() : value;
      return [
        state[i],
        (v) => {
          state[i] = typeof v === "function" ? v(state[i]) : v;
        },
      ];
    },
    useRef(value) {
      const i = cursor++;
      state[i] ??= { current: value };
      return state[i];
    },
    useEffect(fn) {
      effects.push(fn);
    },
  };
  global.Image = class {
    naturalWidth = 4;
    naturalHeight = 3;
    set src(v) {
      this.value = v;
      queueMicrotask(() => this.onload());
    }
  };
  let id = 100;
  const actions = {
    upload: {
      mutateAsync: async (p) => {
        calls.push({ kind: "upload", ...p });
        p.progress(50);
        if (wait) await wait;
        if (fail) throw Error("Upload failed");
        return {
          id: ++id,
          evidence_code: `ANH-BG-20261218-${id}`,
          original_name: p.file.name,
          mime_type: p.file.type,
          file_size: p.file.size,
        };
      },
    },
    remove: {
      mutateAsync: async (id) => {
        calls.push({ kind: "remove", id });
      },
    },
  };
  function resolve(name) {
    if (name === "react") return hooks;
    if (name === "@/hooks/use-handover-evidence")
      return {
        useHandoverEvidenceActions: () => actions,
        useHandoverReportSearch: () => ({}),
        useHandoverEvidenceBlob: () => ({}),
      };
    if (name === "next/image" || name === "next/link") return { default: stub };
    if (name === "lucide-react")
      return { ImagePlus: stub, Trash2: stub, ZoomIn: stub };
    if (name === "@/components/admin/accounts/account-ui")
      return { AccountModal: stub };
    if (name === "@/lib/api-error")
      return { apiErrorMessage: (e) => e.message };
    if (name === "@/lib/format") return { formatDate: String };
    if (name === "./image-upload")
      return load("components/shared/image-upload.tsx", resolve);
    if (name === "@/services/api-client")
      return {
        apiClient: {
          get() {
            throw Error("Real API forbidden");
          },
        },
      };
    return require(name);
  }
  const component = load(
    "components/shared/handover-evidence.tsx",
    resolve,
  ).HandoverEvidenceInput;
  function render() {
    cursor = 0;
    effects.length = 0;
    tree = component({
      contract: 7,
      files,
      disabled: false,
      onBusyChange: (v) => busy.push(v),
      onChange: (v) => {
        files = v;
      },
    });
    effects.forEach((fn) => fn());
    return tree;
  }
  render();
  return {
    calls,
    busy,
    render,
    get files() {
      return files;
    },
    async choose(batch, index) {
      const inputs = nodes(render()).filter(
        (n) => n.type === "input" && n.props.type === "file",
      );
      inputs[index === undefined ? 0 : index + 1].props.onChange({
        target: { files: batch, value: "x" },
      });
      await tick();
    },
    async remove(index = 0) {
      const buttons = nodes(render()).filter(
        (n) => n.type === "button" && text(n).includes("Xóa khỏi"),
      );
      buttons[index].props.onClick();
      await tick();
    },
    async zoom() {
      nodes(render())
        .find(
          (n) =>
            n.type === "button" &&
            n.props["aria-label"]?.startsWith("Phóng to"),
        )
        .props.onClick();
      return render();
    },
  };
}
const image = (name = "room.png", type = "image/png", size = 24) =>
  new File([new Uint8Array(size)], name, { type });
test("multiple images, progress, preview, zoom and deletion work without public URLs", async () => {
  const h = harness();
  await h.choose([image(), image("meter.jpg", "image/jpeg")]);
  assert.equal(h.files.length, 2);
  assert.ok(h.files.every((f) => f.preview.startsWith("blob:")));
  assert.deepEqual(h.busy, [true, false]);
  assert.equal(h.calls.filter((c) => c.kind === "upload").length, 2);
  assert.ok(
    nodes(await h.zoom()).some(
      (n) => n.props?.title === h.files[0].evidence_code,
    ),
  );
  await h.remove();
  assert.equal(h.files.length, 1);
  assert.equal(h.calls.at(-1).kind, "remove");
});
test("replacement of staged image deletes old staging only after upload succeeds", async () => {
  const h = harness();
  await h.choose([image()]);
  const old = h.files[0].id;
  await h.choose([image("replacement.png")], 0);
  assert.equal(h.files.length, 1);
  assert.notEqual(h.files[0].id, old);
  assert.deepEqual(h.calls.at(-1), { kind: "remove", id: old });
});
test("removing historical image changes next snapshot and never deletes historical blob", async () => {
  const h = harness({
    initial: [{ id: 5, evidence_code: "ANH-BG-OLD", original_name: "old.png" }],
  });
  await h.remove();
  assert.equal(h.files.length, 0);
  assert.equal(h.calls.length, 0);
});
test("invalid extension and oversized images are rejected before upload", async () => {
  for (const f of [
    image("bad.txt", "text/plain"),
    image("large.png", "image/png", 5242881),
  ]) {
    const h = harness();
    await h.choose([f]);
    assert.equal(h.calls.length, 0);
    assert.ok(nodes(h.render()).some((n) => n.props?.role === "alert"));
  }
});
test("in flight lock prevents double uploads and failed upload preserves previous image", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const h = harness({ wait: gate });
  const pending = h.choose([image()]);
  await tick();
  await h.choose([image("duplicate.png")]);
  assert.equal(h.calls.length, 1);
  release();
  await pending;
  await tick();
  assert.equal(h.files.length, 1);
  const failed = harness({ initial: h.files, fail: true });
  await failed.choose([image("new.png")], 0);
  assert.equal(failed.files[0].id, h.files[0].id);
  assert.equal(failed.calls.filter((c) => c.kind === "remove").length, 0);
});
test("service sends private multipart with retry key and loads blobs with cancellation", async () => {
  const calls = [];
  const apiClient = {
    async post(...args) {
      calls.push(args);
      args[2].onUploadProgress({ loaded: 4, total: 8 });
      return {
        data: {
          data: {
            id: 1,
            code: "ANH-BG-20261218-0001",
            name: "room.png",
            mime: "image/png",
            size: 10,
          },
        },
      };
    },
    async get(...args) {
      calls.push(args);
      return { data: new Blob(["image"]), headers: { "x-file-size": "5" } };
    },
    async delete(...args) {
      calls.push(args);
    },
  };
  const s = load("services/handover-evidence.service.ts", (name) =>
    name === "./api-client" ? { apiClient } : require(name),
  ).handoverEvidenceService;
  let progress;
  const f = await s.upload(7, image(), "retry", (v) => (progress = v));
  assert.equal(f.evidence_code, "ANH-BG-20261218-0001");
  assert.equal(progress, 50);
  assert.equal(calls[0][0], "/handover-evidence/contracts/7");
  assert.equal(calls[0][2].headers["Idempotency-Key"], "retry");
  const signal = new AbortController().signal;
  await s.file(1, signal);
  assert.equal(calls[1][1].responseType, "blob");
  assert.equal(calls[1][1].signal, signal);
});
test("5MB transport uses bounded private parts and reconstructs bounded download responses", async () => {
  const bytes = new Uint8Array(5 * 1024 * 1024),
    calls = [];
  let uploads = 0;
  const apiClient = {
    async post(url, body, options) {
      calls.push({
        url,
        size: body.get("file").size,
        key: options.headers["Idempotency-Key"],
        hash: body.get("hash"),
      });
      uploads++;
      return {
        data: {
          data: {
            complete: uploads === 5,
            evidence:
              uploads === 5
                ? {
                    id: 9,
                    code: "ANH-BG-20261218-0009",
                    name: "large.png",
                    mime: "image/png",
                    size: bytes.length,
                  }
                : null,
          },
        },
      };
    },
    async get(url, options) {
      return {
        data: new Blob(
          [
            bytes.slice(
              options.params.offset,
              options.params.offset + options.params.length,
            ),
          ],
          { type: "image/png" },
        ),
        headers: { "x-file-size": String(bytes.length) },
      };
    },
  };
  const service = load("services/handover-evidence.service.ts", (name) =>
    name === "./api-client" ? { apiClient } : require(name),
  ).handoverEvidenceService;
  const result = await service.upload(
    7,
    new File([bytes], "large.png", { type: "image/png" }),
    "same-retry",
    () => {},
  );
  assert.equal(result.id, 9);
  assert.equal(calls.length, 5);
  assert.ok(
    calls.every(
      (c) =>
        c.url.endsWith("/parts") &&
        c.size <= 1048576 &&
        c.key === "same-retry" &&
        /^[a-f0-9]{64}$/.test(c.hash),
    ),
  );
  const blob = await service.file(9);
  assert.equal(blob.size, bytes.length);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
});
