import type { MaintenanceOption } from "@/types/admin-maintenance";

export function maintenanceDateTimeInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function maintenanceScheduleDefaults(now = new Date()) {
  return {
    plannedStart: maintenanceDateTimeInput(new Date(now.getTime() + 3_600_000)),
    plannedEnd: maintenanceDateTimeInput(new Date(now.getTime() + 7_200_000)),
  };
}

export type MaintenanceAssignmentForm = {
  technicianId: string;
  plannedStart: string;
  plannedEnd: string;
  note: string;
};

export function maintenanceAssignmentPayload(
  form: MaintenanceAssignmentForm,
  technicians: readonly MaintenanceOption[],
  version: number,
  now = new Date(),
) {
  const technicianId = Number(form.technicianId);
  if (
    !Number.isSafeInteger(technicianId) ||
    technicianId <= 0 ||
    !technicians.some((person) => person.id === technicianId)
  ) {
    throw new Error(
      "Vui lòng chọn kỹ thuật viên được phân quyền tại khu trọ này.",
    );
  }
  const start = Date.parse(form.plannedStart);
  const end = Date.parse(form.plannedEnd);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < now.getTime() ||
    end <= start
  ) {
    throw new Error(
      "Lịch xử lý phải ở tương lai và kết thúc sau thời gian bắt đầu.",
    );
  }
  if (form.note.length > 1000)
    throw new Error("Ghi chú phân công tối đa 1.000 ký tự.");
  return { ...form, technicianId, note: form.note.trim(), version };
}

export function maintenanceStatusGroup(status: string) {
  return ["SUBMITTED", "NEW"].includes(status) ? "PENDING_INTAKE" : status;
}

export function maintenanceKanbanColumns(rows: readonly { status: string }[]) {
  return [
    ...new Set([
      "PENDING_INTAKE",
      "ASSIGNED",
      "IN_PROGRESS",
      "WAITING_PARTS",
      "INSPECTION_PENDING",
      ...rows.map((row) => maintenanceStatusGroup(row.status)),
    ]),
  ];
}
