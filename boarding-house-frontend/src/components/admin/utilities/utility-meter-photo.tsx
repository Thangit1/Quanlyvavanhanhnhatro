"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import {
  IMAGE_TYPES,
  imageFileError,
  PropertyImage,
} from "@/components/shared/image-upload";

/** Local preview only. The current reading API accepts a manual reference, not an image upload. */
export function UtilityMeterPhoto({
  disabled,
  roomCode,
}: {
  disabled: boolean;
  roomCode: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const activeUrl = useRef("");
  const attempt = useRef(0);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(
    null,
  );
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      attempt.current++;
      if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    },
    [],
  );

  async function choose(file?: File) {
    if (disabled || !file) return;
    const current = ++attempt.current;
    const invalid = imageFileError(file);
    setError(invalid);
    if (invalid) return;
    setReading(true);
    let url = "";
    let retained = false;
    try {
      url = URL.createObjectURL(file);
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          if (
            image.naturalWidth * image.naturalHeight > 32_000_000 ||
            image.naturalWidth > 16384 ||
            image.naturalHeight > 16384
          ) {
            reject(
              new Error("Ảnh tối đa 32 triệu điểm ảnh và 16384px mỗi chiều."),
            );
          } else resolve();
        };
        image.onerror = () =>
          reject(
            new Error(
              "Không đọc được ảnh. File có thể bị hỏng hoặc không phải ảnh hợp lệ.",
            ),
          );
        image.src = url;
      });
      if (current !== attempt.current) return;
      const oldUrl = activeUrl.current;
      activeUrl.current = url;
      retained = true;
      setPreview({ url, name: file.name });
      if (oldUrl) URL.revokeObjectURL(oldUrl);
    } catch (failure) {
      if (current === attempt.current)
        setError(
          failure instanceof Error
            ? failure.message
            : "Không thể xem trước ảnh trên thiết bị.",
        );
    } finally {
      if (url && !retained) URL.revokeObjectURL(url);
      if (current === attempt.current) setReading(false);
    }
  }

  function remove() {
    if (disabled) return;
    attempt.current++;
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = "";
    setPreview(null);
    setError("");
    setReading(false);
  }

  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-2">
      <input
        ref={input}
        type="file"
        accept={`${IMAGE_TYPES.join(",")},.jpg,.jpeg,.png,.webp`}
        aria-label={`Chọn ảnh công tơ phòng ${roomCode}`}
        disabled={disabled || reading}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void choose(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || reading}
          onClick={() => input.current?.click()}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-semibold text-link hover:bg-muted disabled:opacity-50"
        >
          <ImagePlus aria-hidden className="size-4 shrink-0" />
          {preview ? "Thay ảnh công tơ" : "Tải ảnh công tơ"}
        </button>
        {preview && (
          <button
            type="button"
            disabled={disabled}
            onClick={remove}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-danger hover:bg-danger-muted disabled:opacity-50"
          >
            <Trash2 aria-hidden className="size-4" />
            Xóa ảnh
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        JPG, JPEG, PNG, WEBP · tối đa 5 MB.
      </p>
      {reading && (
        <p role="status" className="text-xs text-link">
          Đang đọc ảnh trên thiết bị…
        </p>
      )}
      {error && (
        <p role="alert" className="break-words text-xs text-danger">
          {error}
        </p>
      )}
      {preview && (
        <>
          <PropertyImage
            src={preview.url}
            alt={`Ảnh công tơ phòng ${roomCode} — chỉ xem trước trên thiết bị`}
            className="h-24 w-full"
          />
          <p
            className="truncate text-xs text-muted-foreground"
            title={preview.name}
          >
            {preview.name}
          </p>
        </>
      )}
      <p className="text-xs text-warning">
        Chỉ xem trước trên thiết bị, ảnh chưa được lưu trên máy chủ và không
        thay thế mã chứng từ. Ảnh không được giữ khi rời trang, đổi kỳ/nhà trọ
        hoặc chốt thành công.
      </p>
    </div>
  );
}
