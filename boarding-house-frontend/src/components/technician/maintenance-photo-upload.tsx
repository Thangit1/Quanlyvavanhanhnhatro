"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Camera, ImagePlus, LoaderCircle, Upload, X } from "lucide-react";
import { apiErrorMessage } from "@/lib/api-error";

export function maintenancePhotoError(file: File): string {
  if (
    !/^(image\/jpeg|image\/png|image\/webp)$/.test(file.type) ||
    !/\.(jpe?g|png|webp)$/i.test(file.name)
  )
    return "Vui lòng chọn ảnh JPEG, PNG hoặc WebP.";
  if (!file.size) return "Ảnh đã chọn không có dữ liệu.";
  if (file.size > 10 * 1024 * 1024)
    return "Dung lượng ảnh không được vượt quá 10 MB.";
  return "";
}

export function MaintenancePhotoUpload({
  upload,
}: {
  upload: (data: {
    file: File;
    type: string;
    caption: string;
  }) => Promise<unknown>;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);
  function choose(files: File[]) {
    if (locked.current) return;
    setNotice("");
    setPreview("");
    setFile(null);
    const message =
      files.length !== 1
        ? "Vui lòng chọn một ảnh mỗi lần tải lên."
        : maintenancePhotoError(files[0]);
    setError(message);
    if (!message) {
      setFile(files[0]);
      setPreview(URL.createObjectURL(files[0]));
    }
  }
  function clear() {
    setFile(null);
    setPreview("");
    setError("");
    setNotice("");
    if (input.current) input.current.value = "";
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked.current || !file) return;
    const message = maintenancePhotoError(file);
    if (message) {
      setError(message);
      return;
    }
    const form = e.currentTarget;
    const data = new FormData(form);
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await upload({
        file,
        type: String(data.get("type")),
        caption: String(data.get("caption") ?? ""),
      });
      clear();
      form.reset();
      setNotice("Đã tải ảnh lên thành công.");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <form
      noValidate
      onSubmit={submit}
      aria-busy={busy}
      className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-5"
    >
      <h2 className="flex items-center gap-2 font-bold">
        <Camera className="size-5 shrink-0 text-link" />
        Ảnh hiện trường và kết quả
      </h2>
      <label className="block space-y-1 text-sm">
        <span>Loại ảnh</span>
        <select
          name="type"
          disabled={busy}
          className="min-h-11 w-full rounded-xl border px-3"
        >
          <option value="BEFORE">Trước xử lý</option>
          <option value="DURING">Trong xử lý</option>
          <option value="AFTER">Sau xử lý / kết quả</option>
          <option value="DOCUMENT">Tài liệu</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span>Mô tả ảnh</span>
        <input
          name="caption"
          disabled={busy}
          placeholder="Mô tả ảnh"
          className="min-h-11 w-full rounded-xl border px-3"
        />
      </label>
      <input
        ref={input}
        id={id}
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) choose(files);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          choose(Array.from(e.dataTransfer.files));
        }}
        aria-describedby={`${id}-help ${id}-message`}
        className={`flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60 ${dragging ? "border-primary bg-muted" : "border-border hover:border-primary hover:bg-muted"}`}
      >
        <ImagePlus className="size-7 text-link" />
        <span className="font-semibold">
          Nhấn để chọn ảnh hoặc kéo thả ảnh vào đây
        </span>
        <span id={`${id}-help`} className="text-xs text-muted-foreground">
          JPEG, PNG hoặc WebP · Tối đa 10 MB
        </span>
      </button>
      {file && (
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border p-3">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- Local blob preview cannot use image optimization.
            <img
              src={preview}
              alt="Ảnh đã chọn"
              onError={() => {
                setError("Không thể đọc ảnh. Vui lòng chọn ảnh hợp lệ khác.");
                setFile(null);
                setPreview("");
              }}
              className="size-16 shrink-0 rounded-lg object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="break-all text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground">
              {(file.size / 1024 / 1024).toLocaleString("vi-VN", {
                maximumFractionDigits: 2,
              })}{" "}
              MB ({file.size.toLocaleString("vi-VN")} byte)
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className="min-h-11 text-sm font-semibold text-link disabled:opacity-50"
            >
              Thay đổi ảnh
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={clear}
            aria-label="Xóa ảnh đã chọn"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      <div id={`${id}-message`} aria-live="polite">
        {error && (
          <p role="alert" className="break-words text-sm text-danger">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-success">
            {notice}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={!file || busy}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {busy ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <Upload className="size-4" />
        )}
        {busy ? "Đang tải ảnh…" : "Tải ảnh lên"}
      </button>
    </form>
  );
}
