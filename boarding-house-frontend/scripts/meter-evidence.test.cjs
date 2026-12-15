/* eslint-disable @typescript-eslint/no-require-imports */
// Isolated component handlers and actual client validation. No application API calls.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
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
  const loaded = { exports: {} };
  new Function("require", "module", "exports", source)(
    resolve,
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}
function nodes(node) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props?.children)];
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join("");
  if (node == null || typeof node === "boolean") return "";
  return typeof node === "object" ? text(node.props?.children) : String(node);
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const component = () => null;
function harness({
  purpose = "INITIAL",
  type = "ELECTRICITY",
  failUpload = false,
  failDelete = false,
  imageFails = false,
  waitUpload,
} = {}) {
  const state = [],
    calls = [],
    busy = [];
  let cursor = 0,
    id = 0,
    fail = failUpload;
  const hooks = {
    ...React,
    useEffect() {},
    useState(initial) {
      const i = cursor++;
      if (!(i in state))
        state[i] = typeof initial === "function" ? initial() : initial;
      return [
        state[i],
        (value) => {
          state[i] = typeof value === "function" ? value(state[i]) : value;
        },
      ];
    },
    useRef(initial) {
      const i = cursor++;
      state[i] ??= { current: initial };
      return state[i];
    },
  };
  global.Image = class {
    naturalWidth = 4;
    naturalHeight = 3;
    set src(value) {
      this.value = value;
      queueMicrotask(() => (imageFails ? this.onerror() : this.onload()));
    }
  };
  const actions = {
    upload: {
      mutateAsync: async (p) => {
        calls.push({ kind: "upload", ...p });
        if (waitUpload) await waitUpload;
        if (fail) {
          fail = false;
          throw new Error("Network failure");
        }
        return {
          id: ++id,
          code: `MC-${type === "WATER" ? "NUOC" : "DIEN"}-20261215-${String(id).padStart(4, "0")}`,
          name: p.file.name,
          stage: p.stage,
          state: "PENDING",
        };
      },
    },
    remove: {
      mutateAsync: async (value) => {
        calls.push({ kind: "remove", id: value });
        if (failDelete) throw new Error("Cannot delete bound file");
      },
    },
    file: {
      isPending: false,
      mutateAsync: async (value) => {
        calls.push({ kind: "file", id: value });
        return new Blob(["private-image"], { type: "image/png" });
      },
    },
  };
  function resolve(name) {
    if (name === "react") return hooks;
    if (name === "next/image") return { default: component };
    if (name === "lucide-react")
      return { ImagePlus: component, Trash2: component, ZoomIn: component };
    if (name === "@/components/admin/accounts/account-ui")
      return { AccountModal: component };
    if (name === "@/hooks/use-meter-evidence")
      return {
        useMeterEvidenceActions: () => actions,
        useMeterEvidenceHistory: () => ({ data: [] }),
      };
    if (name === "@/providers/auth-provider")
      return { useAuth: () => ({ user: { activeRole: "OWNER" } }) };
    if (name === "@/lib/api-error")
      return { apiErrorMessage: (e) => e.message };
    if (name === "@/lib/format") return { formatDate: String };
    if (name === "./image-upload")
      return load("components/shared/image-upload.tsx", resolve);
    if (name === "@/services/api-client")
      return {
        apiClient: {
          get() {
            throw Error("No real API allowed");
          },
        },
      };
    return require(name);
  }
  const exports = load("components/shared/meter-evidence.tsx", resolve);
  const props = {
    roomId: 7,
    type,
    purpose,
    onBusyChange: (value) => busy.push(value),
  };
  const render = () => {
    cursor = 0;
    return exports.MeterEvidenceInput(props);
  };
  return {
    calls,
    busy,
    render,
    reference() {
      return nodes(render()).find(
        (n) => n.type === "input" && n.props.name === "reference",
      );
    },
    async choose(file, stage = "lắp") {
      const input = nodes(render()).find(
        (n) =>
          n.type === "input" &&
          n.props.type === "file" &&
          n.props["aria-label"].includes(stage),
      );
      input.props.onChange({ target: { files: [file], value: "" } });
      await tick();
    },
    async remove(name) {
      nodes(render())
        .find(
          (n) => n.type === "button" && n.props["aria-label"] === `Xóa ${name}`,
        )
        .props.onClick();
      await tick();
    },
    setManual(value) {
      this.reference().props.onChange({ target: { value } });
    },
    async retry() {
      nodes(render())
        .find((n) => n.type === "button" && text(n) === "Thử tải lại")
        .props.onClick();
      await tick();
    },
  };
}
function image(name = "meter.png", type = "image/png", size = 20) {
  return new File([new Uint8Array(size)], name, { type });
}
test("successful upload uses backend code readonly; preview and zoom are available", async () => {
  const h = harness();
  h.setManual("MANUAL-01");
  await h.choose(image());
  assert.equal(h.calls[0].room, 7);
  assert.equal(h.calls[0].type, "ELECTRICITY");
  assert.equal(h.calls[0].purpose, "INITIAL");
  assert.equal(h.calls[0].stage, "INSTALLATION");
  assert.match(h.reference().props.value, /^MC-DIEN-/);
  assert.equal(h.reference().props.readOnly, true);
  assert.equal(h.reference().props.autoComplete, "off");
  nodes(h.render())
    .find(
      (n) =>
        n.type === "button" && n.props["aria-label"] === "Phóng to meter.png",
    )
    .props.onClick();
  assert.ok(nodes(h.render()).some((n) => n.props?.title === "meter.png"));
  await h.remove("meter.png");
  assert.equal(h.reference().props.value, "MANUAL-01");
  assert.equal(h.reference().props.readOnly, false);
});
test("replace uploads new image before deleting only the prior pending file", async () => {
  const h = harness();
  await h.choose(image("one.png"));
  await h.choose(image("two.png"));
  assert.deepEqual(
    h.calls.map((call) => call.kind),
    ["upload", "upload", "remove"],
  );
  assert.equal(h.calls[2].id, 1);
  assert.match(h.reference().props.value, /0002$/);
  assert.ok(
    !nodes(h.render()).some(
      (n) => n.props?.["aria-label"] === "Phóng to one.png",
    ),
  );
});
test("removal and installation photos carry separate stage codes for both purposes", async () => {
  for (const purpose of ["REPLACEMENT", "ONBOARDING"]) {
    const h = harness({ purpose, type: "WATER" });
    await h.choose(image("removed.png"), "tháo");
    await h.choose(image("installed.png"));
    assert.deepEqual(
      h.calls.map((call) => call.stage),
      ["REMOVAL", "INSTALLATION"],
    );
    assert.equal(h.reference().props.value.split(", ").length, 2);
    assert.match(h.reference().props.value, /MC-NUOC/);
  }
});
test("invalid extension, MIME and size never call upload", async () => {
  for (const file of [
    image("bad.gif"),
    image("bad.png", "text/html"),
    image("empty.png", "image/png", 0),
    image("large.png", "image/png", 5 * 1024 * 1024 + 1),
  ]) {
    const h = harness();
    await h.choose(file);
    assert.equal(h.calls.length, 0);
    assert.ok(nodes(h.render()).some((n) => n.props?.role === "alert"));
    assert.equal(h.reference().props.readOnly, false);
  }
});
test("decode failure does not fake upload success", async () => {
  const h = harness({ imageFails: true });
  await h.choose(image());
  assert.equal(h.calls.length, 0);
  assert.equal(h.reference().props.value, "");
  assert.ok(nodes(h.render()).some((n) => n.props?.role === "alert"));
});
test("network retry keeps same idempotency key and does not show a fake code", async () => {
  const h = harness({ failUpload: true });
  await h.choose(image());
  assert.equal(h.reference().props.value, "");
  assert.equal(h.reference().props.readOnly, false);
  await h.retry();
  assert.equal(h.calls[0].key, h.calls[1].key);
  assert.match(h.reference().props.value, /^MC-DIEN-/);
});
test("upload busy prevents second upload and blanks the required reference until completion", async () => {
  let done;
  const pending = new Promise((resolve) => {
    done = resolve;
  });
  const h = harness({ waitUpload: pending });
  await h.choose(image());
  assert.equal(h.reference().props.value, "");
  assert.equal(h.reference().props.required, true);
  assert.equal(h.reference().props.readOnly, true);
  await h.choose(image("second.png"));
  assert.equal(h.calls.length, 1);
  done();
  await tick();
  assert.match(h.reference().props.value, /^MC-DIEN-/);
  assert.equal(h.busy.at(-1), false);
});
test("failed delete retains the original code and visible image", async () => {
  const h = harness({ failDelete: true });
  await h.choose(image());
  const code = h.reference().props.value;
  await h.remove("meter.png");
  assert.equal(h.reference().props.value, code);
  assert.ok(
    nodes(h.render()).some(
      (n) => n.props?.["aria-label"] === "Phóng to meter.png",
    ),
  );
});
