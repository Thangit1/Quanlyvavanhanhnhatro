"use client";
import NextImage from "next/image";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, ZoomIn } from "lucide-react";
import { AccountModal } from "@/components/admin/accounts/account-ui";
import { imageFileError } from "./image-upload";
import {
  useMeterEvidenceActions,
  useMeterEvidenceHistory,
} from "@/hooks/use-meter-evidence";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDate } from "@/lib/format";
import { useAuth } from "@/providers/auth-provider";
import type {
  MeterEvidence,
  MeterEvidenceFile,
} from "@/services/meter-evidence.service";

const input = "w-full rounded-lg border border-border bg-card p-2 text-sm";
type Uploaded = MeterEvidence & { preview: string };
export function MeterEvidenceInput({
  roomId,
  type,
  purpose,
  disabled = false,
  onBusyChange,
}: {
  roomId: number;
  type: string;
  purpose: "INITIAL" | "REPLACEMENT" | "ONBOARDING";
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const actions = useMeterEvidenceActions();
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasRetry, setHasRetry] = useState(false);
  const [zoom, setZoom] = useState<Uploaded | null>(null);
  const lock = useRef(false),
    alive = useRef(true),
    urls = useRef(new Set<string>());
  const retry = useRef<{ file: File; stage: string; key: string } | null>(null);
  useEffect(() => {
    alive.current = true;
    onBusyChange?.(false);
    const tracked = urls.current;
    return () => {
      alive.current = false;
      tracked.forEach(URL.revokeObjectURL);
    };
  }, [onBusyChange]);
  function working(value: boolean) {
    lock.current = value;
    if (alive.current) {
      setBusy(value);
      onBusyChange?.(value);
    }
  }
  async function choose(file: File | undefined, stage: string) {
    if (!file || disabled || lock.current) return;
    const invalid = imageFileError(file);
    setHasRetry(false);
    setError(invalid);
    if (invalid) return;
    working(true);
    const preview = URL.createObjectURL(file);
    urls.current.add(preview);
    let retained = false;
    try {
      await new Promise<void>((resolve, reject) => {
        const picture = new Image();
        picture.onload = () =>
          picture.naturalWidth * picture.naturalHeight > 32_000_000 ||
          picture.naturalWidth > 16384 ||
          picture.naturalHeight > 16384
            ? reject(
                new Error("Ảnh tối đa 32 triệu điểm ảnh và 16384px mỗi chiều."),
              )
            : resolve();
        picture.onerror = () =>
          reject(new Error("Ảnh bị hỏng hoặc không đọc được."));
        picture.src = preview;
      });
      if (
        !retry.current ||
        retry.current.file !== file ||
        retry.current.stage !== stage
      )
        retry.current = { file, stage, key: crypto.randomUUID() };
      setHasRetry(true);
      const result = await actions.upload.mutateAsync({
        room: roomId,
        type,
        purpose,
        stage,
        file,
        key: retry.current.key,
      });
      if (!alive.current) return; // A committed unused upload expires server-side.
      const old = files.find((item) => item.stage === stage);
      if (old) await actions.remove.mutateAsync(old.id);
      if (!alive.current) return;
      setFiles((current) => [
        ...current.filter((item) => item.stage !== stage),
        { ...result, preview },
      ]);
      if (old) {
        URL.revokeObjectURL(old.preview);
        urls.current.delete(old.preview);
      }
      retained = true;
      retry.current = null;
      setHasRetry(false);
    } catch (failure) {
      if (alive.current)
        setError(
          failure instanceof Error && !("isAxiosError" in failure)
            ? failure.message
            : apiErrorMessage(failure),
        );
    } finally {
      if (!retained) {
        URL.revokeObjectURL(preview);
        urls.current.delete(preview);
      }
      working(false);
    }
  }
  async function remove(file: Uploaded) {
    if (disabled || lock.current) return;
    working(true);
    setError("");
    try {
      await actions.remove.mutateAsync(file.id);
      if (alive.current) {
        setFiles((items) => items.filter((item) => item.id !== file.id));
        URL.revokeObjectURL(file.preview);
        urls.current.delete(file.preview);
      }
    } catch (failure) {
      if (alive.current) setError(apiErrorMessage(failure));
    } finally {
      working(false);
    }
  }
  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <p className="text-sm font-semibold">
        Ảnh minh chứng công tơ {type === "ELECTRICITY" ? "điện" : "nước"}
      </p>
      <div className="flex flex-wrap gap-2">
        {(purpose === "INITIAL"
          ? ["INSTALLATION"]
          : ["REMOVAL", "INSTALLATION"]
        ).map((stage) => (
          <label
            key={stage}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${disabled || busy ? "pointer-events-none opacity-50" : ""}`}
          >
            <ImagePlus className="size-4" />
            {files.some((f) => f.stage === stage) ? "Thay ảnh" : "Tải ảnh"}{" "}
            {stage === "REMOVAL" ? "tháo công tơ" : "lắp công tơ"}
            <input
              aria-label={`Ảnh ${stage === "REMOVAL" ? "tháo" : "lắp"} công tơ`}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={disabled || busy || !roomId}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void choose(file, stage);
              }}
            />
          </label>
        ))}
      </div>
      {busy && (
        <p role="status" className="text-sm text-primary">
          Đang tải/xử lý ảnh, vui lòng chờ...
        </p>
      )}
      {files.map((file) => (
        <div
          key={file.id}
          className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-2"
        >
          <button
            type="button"
            aria-label={`Phóng to ${file.name}`}
            onClick={() => setZoom(file)}
            className="shrink-0"
          >
            <NextImage
              unoptimized
              width={1200}
              height={900}
              src={file.preview}
              alt={file.name}
              className="size-16 rounded-lg object-cover"
            />
          </button>
          <div className="min-w-0 flex-1 break-all text-xs">
            <p>{file.name}</p>
            <p className="font-semibold">{file.code}</p>
          </div>
          <button
            type="button"
            disabled={disabled || busy}
            className="rounded-lg p-2 text-danger"
            aria-label={`Xóa ${file.name}`}
            onClick={() => void remove(file)}
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <label className="block space-y-1 text-sm">
        <span>
          {files.length
            ? "Mã minh chứng tự động"
            : "Mã biên bản đối chiếu (khi không tải ảnh)"}
        </span>
        <input
          name="reference"
          required
          maxLength={500}
          autoComplete="off"
          data-lpignore="true"
          data-1p-ignore="true"
          readOnly={files.length > 0 || busy}
          className={input}
          value={
            busy
              ? ""
              : files.length
                ? files.map((file) => file.code).join(", ")
                : manual
          }
          onChange={(event) => setManual(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        JPG, JPEG, PNG, WEBP tối đa 5 MB. Ảnh được lưu riêng tư; chỉ gắn lịch sử
        khi lưu nghiệp vụ thành công. Ảnh chờ hết hạn sau 48 giờ.
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
          {hasRetry && (
            <button
              type="button"
              disabled={disabled || busy}
              className="ml-2 text-primary underline"
              onClick={() => {
                const attempt = retry.current;
                if (attempt) void choose(attempt.file, attempt.stage);
              }}
            >
              Thử tải lại
            </button>
          )}
        </p>
      )}
      {zoom && (
        <AccountModal title={zoom.name} onClose={() => setZoom(null)}>
          <NextImage
            unoptimized
            width={1200}
            height={900}
            src={zoom.preview}
            alt={zoom.name}
            className="max-h-[70dvh] w-full object-contain"
          />
        </AccountModal>
      )}
    </div>
  );
}

export function MeterEvidenceLinks({ files }: { files?: MeterEvidenceFile[] }) {
  const actions = useMeterEvidenceActions();
  const [zoom, setZoom] = useState<{ url: string; name: string } | null>(null),
    [error, setError] = useState("");
  const urls = useRef(new Set<string>()),
    alive = useRef(true);
  useEffect(() => {
    const tracked = urls.current;
    alive.current = true;
    return () => {
      alive.current = false;
      tracked.forEach(URL.revokeObjectURL);
    };
  }, []);
  async function view(file: MeterEvidenceFile) {
    setError("");
    try {
      const blob = await actions.file.mutateAsync(file.id);
      if (!alive.current) return;
      const url = URL.createObjectURL(blob);
      urls.current.add(url);
      setZoom({ url, name: file.original_name });
    } catch (failure) {
      if (alive.current) setError(apiErrorMessage(failure));
    }
  }
  function close() {
    if (zoom) {
      URL.revokeObjectURL(zoom.url);
      urls.current.delete(zoom.url);
    }
    setZoom(null);
  }
  return (
    <div className="mt-2 space-y-2">
      {files?.map((file) => (
        <button
          key={file.id}
          type="button"
          disabled={actions.file.isPending}
          className="mr-2 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs text-primary"
          onClick={() => void view(file)}
        >
          <ZoomIn className="size-3" />
          {file.evidence_code} ·{" "}
          {file.stage === "REMOVAL" ? "Ảnh tháo" : "Ảnh lắp"}
        </button>
      ))}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {zoom && (
        <AccountModal title={zoom.name} onClose={close}>
          <NextImage
            unoptimized
            width={1200}
            height={900}
            src={zoom.url}
            alt={zoom.name}
            className="max-h-[70dvh] w-full object-contain"
          />
        </AccountModal>
      )}
    </div>
  );
}
export function MeterEvidenceHistory({ roomId }: { roomId: number }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(0);
  const allowed = !!user && ["OWNER", "MANAGER"].includes(user.activeRole);
  const query = useMeterEvidenceHistory(roomId, page, allowed && open);
  if (!allowed) return null;
  return (
    <details
      className="mt-4 rounded-xl border p-3"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-semibold">
        Lịch sử công tơ và ảnh minh chứng
      </summary>
      {query.isLoading ? (
        <p role="status">Đang tải...</p>
      ) : query.isError ? (
        <p role="alert">
          Không tải được lịch sử.{" "}
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="text-primary underline"
          >
            Thử lại
          </button>
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {!query.data?.length && (
            <p className="text-sm">Chưa có sự kiện ở trang này.</p>
          )}
          {query.data?.map((event) => (
            <div key={event.id} className="rounded-lg bg-muted p-3 text-sm">
              <p>
                {event.meter_type === "ELECTRICITY" ? "Điện" : "Nước"} ·{" "}
                {event.old_code === "INITIAL"
                  ? "Lắp ban đầu"
                  : event.old_code + " →"}{" "}
                {event.new_code}
              </p>
              <p>
                {formatDate(event.occurred_at, true)} ·{" "}
                {event.evidence_reference}
              </p>
              <p>
                Chỉ số trước/tháo:{" "}
                {String(event.removed_reading ?? event.old_reading)} · Chỉ số
                lắp: {String(event.new_reading)}
              </p>
              <p>{event.reason}</p>
              <MeterEvidenceLinks files={event.evidenceFiles} />
            </div>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              className="text-sm text-primary disabled:opacity-40"
              onClick={() => setPage(page - 1)}
            >
              Trang trước
            </button>
            <button
              type="button"
              disabled={(query.data?.length ?? 0) < 20}
              className="text-sm text-primary disabled:opacity-40"
              onClick={() => setPage(page + 1)}
            >
              Trang sau
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
