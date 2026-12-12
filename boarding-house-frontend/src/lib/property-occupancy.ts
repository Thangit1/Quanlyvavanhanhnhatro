import type {
  OccupancyReportDetail,
  PropertyOccupancy,
} from "@/types/admin-report";

function nonNegativeNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/** Consume the report's camelCase JSON, not its internal SQL column aliases. */
export function propertyOccupancy(
  details:
    readonly (OccupancyReportDetail | null | undefined)[] | null | undefined,
): PropertyOccupancy[] {
  if (!Array.isArray(details)) return [];
  return details
    .filter((row) => row != null)
    .map((row) => {
      const total = nonNegativeNumber(row.totalRooms);
      const maintenance = nonNegativeNumber(row.maintenanceRooms);
      const inactive = nonNegativeNumber(row.inactiveRooms);
      const occupied = nonNegativeNumber(row.occupiedRooms);
      // LEFT JOIN aggregates may be NULL for properties without any rooms.
      const available =
        total === 0
          ? 0
          : total != null && maintenance != null && inactive != null
            ? Math.max(0, total - maintenance - inactive)
            : null;
      const reported = nonNegativeNumber(row.occupancyRate);
      const rate =
        available === 0
          ? 0
          : (reported ??
            (available != null && occupied != null
              ? Math.round((occupied / available) * 10000) / 100
              : null));
      return {
        propertyName:
          typeof row.propertyName === "string"
            ? row.propertyName.trim() || null
            : null,
        occupancyRate: rate == null ? null : Math.min(100, rate),
      };
    });
}
