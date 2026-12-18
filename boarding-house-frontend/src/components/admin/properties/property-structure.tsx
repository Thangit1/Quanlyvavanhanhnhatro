"use client";

import { useRef, useState, type FormEvent } from "react";
import { IntegerInput } from "@/components/ui/number-input";
import { AccountModal } from "@/components/admin/accounts/account-ui";
import {
  useAdminProperty,
  usePropertyMutations,
} from "@/hooks/use-admin-properties";
import { apiErrorMessage, normalizeAdminCode } from "@/lib/api-error";
import { useAuth } from "@/providers/auth-provider";
import { FLOOR_NUMBER_ERROR, isValidFloorNumber } from "@/lib/floor-number";
import type { Floor } from "@/types/admin-property";

const input =
  "mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm";
const button =
  "rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-40";
type Kind = "building" | "floor";
export type CreatedStructure = {
  kind: Kind;
  id: number;
  propertyId: number;
  buildingId: number;
};

export function PropertyStructureCreateDialog({
  propertyId,
  kind,
  buildingId = 0,
  onClose,
  onCreated,
  floor,
}: {
  propertyId: number;
  kind: Kind;
  buildingId?: number;
  onClose: () => void;
  onCreated?: (created: CreatedStructure) => void;
  floor?: Floor;
}) {
  const { user } = useAuth();
  const query = useAdminProperty(propertyId);
  const mutations = usePropertyMutations(propertyId);
  const [parentId, setParentId] = useState(buildingId);
  const [code, setCode] = useState(floor?.code ?? "");
  const [name, setName] = useState(floor?.name ?? "");
  const [floorNumber, setFloorNumber] = useState(
    floor?.floorNumber == null ? "" : String(floor.floorNumber),
  );
  const [invalidFloorAttempt, setInvalidFloorAttempt] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const pending =
    mutations.building.isPending ||
    mutations.floor.isPending ||
    mutations.floorNumber.isPending;
  const canWrite =
    user?.activeRole === "OWNER" || user?.activeRole === "MANAGER";
  const buildings = query.data?.buildings ?? [];
  const parent = buildings.find((b) => b.id === parentId);
  const invalidFloor =
    kind === "floor" &&
    (invalidFloorAttempt || !isValidFloorNumber(floorNumber));
  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (lock.current) return;
    setError("");
    if (invalidFloor) return;
    if (!canWrite || !query.data || query.isError) {
      setError(
        "Không thể xác minh quyền truy cập hoặc cấu trúc nhà trọ. Hãy tải lại dữ liệu.",
      );
      return;
    }
    if (kind === "floor" && parentId !== 0 && !parent) {
      setError("Chọn dãy/tòa thuộc nhà trọ này trước khi thêm tầng.");
      return;
    }
    const siblings =
      kind === "building"
        ? buildings
        : (parent?.floors ?? query.data.floors ?? []);
    const normalizedCode = code.trim().toUpperCase();
    const normalizedName = name.trim().replace(/\s+/g, " ");
    const compare = (value: string) =>
      value
        .normalize("NFC")
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("vi-VN");
    if (
      !/^[A-Z0-9_-]{1,30}$/.test(normalizedCode) ||
      !normalizedName ||
      normalizedName.length > 100
    ) {
      setError(
        "Mã tối đa 30 ký tự, chỉ gồm chữ không dấu, số, dấu - hoặc _. Tên từ 1 đến 100 ký tự.",
      );
      return;
    }
    if (
      !floor &&
      siblings.some(
        (item) =>
          compare(item.code) === compare(normalizedCode) ||
          compare(item.name) === compare(normalizedName),
      )
    ) {
      setError(
        `Mã hoặc tên đã tồn tại trong ${kind === "building" ? "nhà trọ" : "dãy/tòa"} đang chọn.`,
      );
      return;
    }
    const number = floorNumber === "" ? undefined : Number(floorNumber);
    lock.current = true;
    try {
      if (floor) {
        await mutations.floorNumber.mutateAsync({
          floorId: floor.id,
          floorNumber: number,
        });
        onClose();
        return;
      }
      const payload = {
        code: normalizedCode,
        name: normalizedName,
        displayOrder:
          Math.max(0, ...siblings.map((item) => item.displayOrder)) + 1,
      };
      const result =
        kind === "building"
          ? await mutations.building.mutateAsync(payload)
          : await mutations.floor.mutateAsync({
              ...payload,
              buildingId: parentId || undefined,
              floorNumber: number,
            });
      onCreated?.({
        kind,
        id: result.id,
        propertyId,
        buildingId: kind === "building" ? result.id : parentId,
      });
      onClose();
    } catch (requestError) {
      setError(
        apiErrorMessage(
          requestError,
          floor
            ? "Không thể cập nhật số tầng. Hãy kiểm tra quyền truy cập và thử lại."
            : "Không thể tạo cấu trúc. Hãy kiểm tra mã trùng và quyền truy cập.",
        ),
      );
    } finally {
      lock.current = false;
    }
  }
  return (
    <AccountModal
      title={
        floor
          ? "Sửa số tầng"
          : kind === "building"
            ? "Thêm dãy/tòa"
            : "Thêm tầng"
      }
      onClose={() => {
        if (!lock.current) onClose();
      }}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Nhà trọ: {query.data?.name ?? "Đang tải..."}
        </p>
        {query.isError && (
          <div role="alert">
            Không tải được cấu trúc.{" "}
            <button
              type="button"
              className="text-primary underline"
              onClick={() => void query.refetch()}
            >
              Thử lại
            </button>
          </div>
        )}
        <fieldset
          disabled={pending || !canWrite || !query.data || query.isError}
          className="space-y-4"
        >
          {kind === "floor" && (
            <label className="block text-sm font-semibold">
              Dãy/tòa (tùy chọn)
              <select
                disabled={!!floor}
                className={input}
                value={parentId || ""}
                onChange={(e) => setParentId(Number(e.target.value))}
              >
                <option value="">Trực thuộc nhà trọ</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm font-semibold">
            Mã *
            <input
              required
              disabled={!!floor}
              maxLength={30}
              pattern="[A-Za-z0-9_-]+"
              className={input}
              value={code}
              onChange={(e) => setCode(normalizeAdminCode(e.target.value))}
            />
          </label>
          <label className="block text-sm font-semibold">
            Tên hiển thị *
            <input
              required
              disabled={!!floor}
              maxLength={100}
              className={input}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {kind === "floor" && (
            <label className="block text-sm font-semibold">
              Số tầng (tùy chọn)
              <IntegerInput
                step={1}
                min={0}
                max={2147483647}
                inputMode="numeric"
                aria-invalid={invalidFloor}
                aria-describedby={
                  invalidFloor ? "floor-number-error" : undefined
                }
                className={
                  invalidFloor
                    ? `${input.replace("border-border", "border-danger")} outline-danger`
                    : input
                }
                value={floorNumber}
                onChange={(e) => {
                  setFloorNumber(e.target.value);
                  setInvalidFloorAttempt(e.target.validity?.badInput ?? false);
                }}
                onKeyDown={(e) => {
                  if (
                    !e.ctrlKey &&
                    !e.metaKey &&
                    !e.altKey &&
                    e.key.length === 1 &&
                    !/^\d$/.test(e.key)
                  ) {
                    e.preventDefault();
                    setInvalidFloorAttempt(true);
                  }
                }}
                onPaste={(e) => {
                  if (!isValidFloorNumber(e.clipboardData.getData("text"))) {
                    e.preventDefault();
                    setInvalidFloorAttempt(true);
                  }
                }}
                onInvalid={() => setInvalidFloorAttempt(true)}
              />
              {invalidFloor && (
                <span
                  id="floor-number-error"
                  role="alert"
                  className="mt-1.5 block text-sm font-normal text-danger"
                >
                  {FLOOR_NUMBER_ERROR}
                </span>
              )}
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                0 là tầng trệt. Có thể để trống.
              </span>
            </label>
          )}
        </fieldset>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-danger-muted p-3 text-sm text-danger"
          >
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={pending}
            className={button}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={
              pending ||
              invalidFloor ||
              !canWrite ||
              !query.data ||
              query.isError ||
              (kind === "floor" && parentId !== 0 && !parent)
            }
            className={`${button} bg-primary text-white hover:bg-primary-hover`}
          >
            {pending ? "Đang lưu..." : "Lưu"}
          </button>
        </div>
      </form>
    </AccountModal>
  );
}

export function PropertyStructurePanel({ propertyId }: { propertyId: number }) {
  const query = useAdminProperty(propertyId);
  const { user } = useAuth();
  const [kind, setKind] = useState<Kind | null>(null);
  const [editingFloor, setEditingFloor] = useState<{
    floor: Floor;
    buildingId: number;
  } | null>(null);
  const buildings = query.data?.buildings ?? [];
  const canWrite =
    user?.activeRole === "OWNER" || user?.activeRole === "MANAGER";
  return (
    <section
      id="property-structure"
      className="surface-card space-y-4 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Cấu trúc dãy/tòa và tầng</h2>
          <p className="text-sm text-muted-foreground">
            {buildings.length} dãy/tòa ·{" "}
            {buildings.reduce((sum, b) => sum + b.floors.length, 0) +
              (query.data?.floors?.length ?? 0)}{" "}
            tầng
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={!query.data || query.isError}
              onClick={() => setKind("building")}
            >
              + Thêm dãy/tòa
            </button>
            <button
              type="button"
              className={`${button} bg-primary text-white`}
              disabled={!query.data || query.isError}
              onClick={() => setKind("floor")}
            >
              + Thêm tầng
            </button>
          </div>
        )}
      </div>
      {query.isLoading ? (
        <p role="status">Đang tải cấu trúc...</p>
      ) : query.isError ? (
        <p role="alert">
          Không tải được cấu trúc.{" "}
          <button
            type="button"
            className="text-primary underline"
            onClick={() => void query.refetch()}
          >
            Thử lại
          </button>
        </p>
      ) : buildings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Chưa có dãy/tòa. Có thể tạo phòng trực thuộc nhà trọ; dãy/tòa và tầng
          là tùy chọn. Có thể thêm tầng trực tiếp cho nhà trọ hoặc theo dãy/tòa.
        </p>
      ) : (
        buildings.map((b) => (
          <div key={b.id} className="rounded-xl border p-4">
            <div className="font-bold">
              {b.name}{" "}
              <span className="text-xs text-muted-foreground">({b.code})</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {b.floors.map((f) => (
                <span
                  key={f.id}
                  className="rounded-lg bg-muted px-3 py-2 text-sm"
                >
                  {f.name} ({f.code}) · {f.totalRooms} phòng
                  {canWrite && (
                    <button
                      type="button"
                      disabled={query.isError}
                      aria-label={`Sửa số tầng ${f.name}`}
                      onClick={() =>
                        setEditingFloor({ floor: f, buildingId: b.id })
                      }
                      className="ml-2 text-xs font-semibold text-primary"
                    >
                      Sửa số tầng
                    </button>
                  )}
                </span>
              ))}
              {b.floors.length === 0 && (
                <span className="text-sm text-muted-foreground">
                  Chưa có tầng
                </span>
              )}
            </div>
          </div>
        ))
      )}
      {kind && (
        <PropertyStructureCreateDialog
          propertyId={propertyId}
          kind={kind}
          onClose={() => setKind(null)}
        />
      )}
      {editingFloor && (
        <PropertyStructureCreateDialog
          propertyId={propertyId}
          kind="floor"
          buildingId={editingFloor.buildingId}
          floor={editingFloor.floor}
          onClose={() => setEditingFloor(null)}
        />
      )}
      {!!query.data?.floors?.length && (
        <div className="rounded-xl border p-4">
          <h3 className="font-bold">Tầng trực thuộc nhà trọ</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {query.data.floors.map((floor) => (
              <span
                key={floor.id}
                className="rounded-lg bg-muted px-3 py-2 text-sm"
              >
                {floor.name} ({floor.code}) · {floor.totalRooms} phòng
                {canWrite && (
                  <button
                    type="button"
                    disabled={query.isError}
                    aria-label={`Sửa số tầng ${floor.name}`}
                    onClick={() => setEditingFloor({ floor, buildingId: 0 })}
                    className="ml-2 text-xs font-semibold text-primary"
                  >
                    Sửa số tầng
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
