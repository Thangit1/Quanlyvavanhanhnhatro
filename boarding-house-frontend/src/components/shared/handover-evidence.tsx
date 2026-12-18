"use client";
import NextImage from "next/image";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, ZoomIn } from "lucide-react";
import { AccountModal } from "@/components/admin/accounts/account-ui";
import { imageFileError } from "./image-upload";
import {
  useHandoverEvidenceActions,
  useHandoverEvidenceBlob,
  useHandoverReportSearch,
} from "@/hooks/use-handover-evidence";
import Link from "next/link";
import { type HandoverEvidenceFile } from "@/services/handover-evidence.service";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/format";

type Picture = HandoverEvidenceFile & { pending?: boolean; preview?: string };
export function HandoverReportSearch({
  portal,
}: {
  portal: "admin" | "tenant";
}) {
  const [input, setInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(0);
  const result = useHandoverReportSearch(keyword, page);
  useEffect(() => {
    const timer = setTimeout(() => {
      setKeyword(input.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);
  return (
    <section className="space-y-2 text-sm">
      <label className="block">
        Tra cứu biên bản
        <input
          value={input}
          maxLength={128}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Mã biên bản, mã hợp đồng hoặc mã phòng"
          className="mt-1 w-full rounded-xl border border-input px-3 py-2"
        />
      </label>
      {result.isFetching && <p role="status">Đang tra cứu…</p>}
      {result.error && (
        <p role="alert" className="text-danger">
          {apiErrorMessage(result.error, "Không tra cứu được biên bản.")}
        </p>
      )}
      {keyword && result.data?.length === 0 && (
        <p>Không tìm thấy biên bản trong phạm vi của bạn.</p>
      )}
      {result.data?.slice(0, 20).map((r) => (
        <p key={`${r.contract_id}-${r.version}`} className="break-words">
          <Link
            className="text-link underline"
            href={`/${portal}/contracts/${r.contract_id}#handover-preview`}
          >
            {r.report_code ?? `BBBG-${r.contract_id}-${r.version}`} ·{" "}
            {r.contract_code} · {r.room_code} · Phiên bản {r.version}
          </Link>
        </p>
      ))}
      {keyword && (
        <div className="flex gap-3">
          <button
            type="button"
            disabled={page === 0 || result.isFetching}
            onClick={() => setPage(page - 1)}
          >
            Trước
          </button>
          <span>Trang {page + 1}</span>
          <button
            type="button"
            disabled={
              !result.data || result.data.length <= 20 || result.isFetching
            }
            onClick={() => setPage(page + 1)}
          >
            Sau
          </button>
        </div>
      )}
    </section>
  );
}
export function HandoverEvidenceGallery({
  files,
  kind = "handover",
}: {
  kind?: "handover" | "deposit";
  files: HandoverEvidenceFile[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {files.map((f) => (
        <PrivatePicture key={f.id} file={f} kind={kind} />
      ))}
    </div>
  );
}
/** Avoid fetching large private blobs until the user opens a history entry. */
export function EvidenceGalleryDisclosure({
  files,
  kind = "handover",
}: {
  files: HandoverEvidenceFile[];
  kind?: "handover" | "deposit";
}) {
  const [open, setOpen] = useState(false);
  if (!files.length) return null;
  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="rounded-xl border p-2"
    >
      <summary className="cursor-pointer">
        Xem ảnh minh chứng ({files.length})
      </summary>
      {open && <HandoverEvidenceGallery files={files} kind={kind} />}
    </details>
  );
}
function PrivatePicture({
  file,
  kind = "handover",
}: {
  file: HandoverEvidenceFile;
  kind?: "handover" | "deposit";
}) {
  const [src, setSrc] = useState("");
  const blob = useHandoverEvidenceBlob(file.id, kind);
  const error = blob.error
    ? apiErrorMessage(blob.error, "Không tải được ảnh minh chứng.")
    : "";
  const visibleSrc = blob.data && !error ? src : "";
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!blob.data) return;
    const url = URL.createObjectURL(blob.data);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Blob URL must be created and revoked with its browser lifecycle.
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob.data]);
  return (
    <figure className="min-w-0 rounded-xl border p-3">
      {visibleSrc && (
        <button
          type="button"
          className="block w-full"
          onClick={() => setZoom(true)}
          aria-label={`Phóng to ${file.evidence_code}`}
        >
          <NextImage
            unoptimized
            src={visibleSrc}
            width={480}
            height={260}
            className="h-40 w-full rounded-lg object-contain"
            alt={file.original_name}
          />
        </button>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {!visibleSrc && !error && <p role="status">Đang tải ảnh…</p>}
      <figcaption className="mt-2 break-words text-xs">
        {file.evidence_code}
        <br />
        {file.actor_name}
        {file.uploaded_at && ` · ${formatDate(file.uploaded_at, true)}`}
      </figcaption>
      {zoom && visibleSrc && (
        <AccountModal title={file.evidence_code} onClose={() => setZoom(false)}>
          <NextImage
            unoptimized
            src={visibleSrc}
            width={1200}
            height={900}
            className="max-h-[75vh] w-full object-contain"
            alt={file.original_name}
          />
        </AccountModal>
      )}
    </figure>
  );
}
export function HandoverEvidenceInput({
  contract,
  files,
  onChange,
  disabled,
  onBusyChange,
  kind = "handover",
}: {
  kind?: "handover" | "deposit";
  contract: number;
  files: Picture[];
  onChange: (files: Picture[]) => void;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const actions = useHandoverEvidenceActions(kind);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [preview, setPreview] = useState("");
  const [zoom, setZoom] = useState<Picture | null>(null);
  const lock = useRef(false),
    alive = useRef(true),
    urls = useRef(new Set<string>());
  const currentFiles = useRef<Picture[]>([]);
  useEffect(() => {
    currentFiles.current = files;
  }, [files]);
  const [working, setWorking] = useState(false);
  const retryKeys = useRef(new WeakMap<File, string>());
  useEffect(() => {
    alive.current = true;
    const tracked = urls.current;
    return () => {
      alive.current = false;
      tracked.forEach(URL.revokeObjectURL);
    };
  }, []);
  async function choose(selected: FileList | null, replace?: number) {
    if (!selected || disabled || lock.current) return;
    const batch = Array.from(selected);
    if (
      currentFiles.current.length +
        batch.length -
        (replace === undefined ? 0 : 1) >
      20
    ) {
      setError("Tối đa 20 ảnh mỗi lần.");
      return;
    }
    lock.current = true;
    setWorking(true);
    onBusyChange(true);
    setError("");
    try {
      for (const file of batch) {
        const invalid = imageFileError(file);
        if (invalid) throw new Error(invalid);
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        setPreview(url);
        setProgress(0);
        await new Promise<void>((resolve, reject) => {
          const img = new Image();
          img.onload = () =>
            img.naturalWidth > 16384 ||
            img.naturalHeight > 16384 ||
            img.naturalWidth * img.naturalHeight > 32_000_000
              ? reject(
                  new Error(
                    "Ảnh tối đa 32 triệu điểm ảnh và 16384px mỗi chiều.",
                  ),
                )
              : resolve();
          img.onerror = () =>
            reject(new Error("Ảnh bị hỏng hoặc không đọc được."));
          img.src = url;
        });
        let key = retryKeys.current.get(file);
        if (!key) {
          key = crypto.randomUUID();
          retryKeys.current.set(file, key);
        }
        const uploaded = await actions.upload.mutateAsync({
          contract,
          file,
          key,
          progress: (value) => {
            if (alive.current) setProgress(value);
          },
        });
        if (!alive.current) return;
        const next: Picture = { ...uploaded, pending: true, preview: url };
        const existing = currentFiles.current;
        const updated =
          replace === undefined
            ? [...existing, next]
            : existing.map((f, i) => (i === replace ? next : f));
        const old = replace === undefined ? undefined : existing[replace];
        currentFiles.current = updated;
        onChange(updated);
        setProgress(100);
        if (old?.pending) {
          try {
            await actions.remove.mutateAsync(old.id);
          } catch {
            setError("Ảnh mới đã tải; ảnh chờ cũ sẽ hết hạn sau 48 giờ.");
          }
        }
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error && !("isAxiosError" in e)
            ? e.message
            : apiErrorMessage(
                e,
                "Không tải được ảnh. Hãy chọn lại để thử lại.",
              ),
        );
    } finally {
      lock.current = false;
      if (alive.current) setWorking(false);
      if (alive.current) {
        setPreview("");
        onBusyChange(false);
      }
    }
  }
  async function remove(index: number) {
    if (disabled || lock.current) return;
    lock.current = true;
    setWorking(true);
    onBusyChange(true);
    setError("");
    try {
      const f = currentFiles.current[index];
      if (f.pending) await actions.remove.mutateAsync(f.id);
      const next = currentFiles.current.filter((_, i) => i !== index);
      currentFiles.current = next;
      onChange(next);
    } catch (e) {
      setError(apiErrorMessage(e, "Không xóa được ảnh chờ."));
    } finally {
      lock.current = false;
      if (alive.current) setWorking(false);
      onBusyChange(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-3">
      <h4 className="font-semibold">
        Ảnh minh chứng {kind === "deposit" ? "tiền cọc" : "bàn giao"}
      </h4>
      <p className="text-xs text-muted-foreground">
        JPG, JPEG, PNG, WEBP · tối đa 5 MB/ảnh, 20 ảnh/lần. Ảnh đã chốt được giữ
        trong lịch sử.
      </p>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm">
        <ImagePlus size={16} />
        Thêm ảnh
        <input
          className="sr-only"
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          multiple
          disabled={disabled || working}
          onChange={(e) => {
            void choose(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {preview && (
        <div role="status" aria-live="polite">
          <NextImage
            unoptimized
            src={preview}
            width={240}
            height={160}
            className="h-28 w-full object-contain"
            alt="Ảnh đang tải"
          />
          <progress className="w-full" max={100} value={progress} />
          <span>Đang tải {progress}%</span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {files.map((f, i) => (
          <div key={f.id} className="min-w-0 space-y-2 rounded-xl border p-2">
            {f.preview ? (
              <button
                type="button"
                className="w-full"
                onClick={() => setZoom(f)}
                aria-label={`Phóng to ${f.evidence_code}`}
              >
                <NextImage
                  unoptimized
                  src={f.preview}
                  width={400}
                  height={240}
                  className="h-32 w-full object-contain"
                  alt={f.original_name}
                />
                <ZoomIn size={16} />
              </button>
            ) : (
              <PrivatePicture file={f} kind={kind} />
            )}
            <p className="break-words text-xs">{f.evidence_code}</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="cursor-pointer text-link">
                Thay thế ảnh
                <input
                  className="sr-only"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  disabled={disabled || working}
                  onChange={(e) => {
                    void choose(e.target.files, i);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-danger"
                disabled={disabled || working}
                onClick={() => void remove(i)}
              >
                <Trash2 size={14} />
                Xóa khỏi bản đang lập
              </button>
            </div>
          </div>
        ))}
      </div>
      {zoom?.preview && (
        <AccountModal title={zoom.evidence_code} onClose={() => setZoom(null)}>
          <NextImage
            unoptimized
            src={zoom.preview}
            width={1200}
            height={900}
            className="max-h-[75vh] w-full object-contain"
            alt={zoom.original_name}
          />
        </AccountModal>
      )}
    </section>
  );
}
