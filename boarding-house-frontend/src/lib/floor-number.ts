export const FLOOR_NUMBER_ERROR =
  "Số tầng phải là số nguyên lớn hơn hoặc bằng 0.";

// Keep the optional input blank; the API stores non-empty values as Java Integer.
export function isValidFloorNumber(value: string): boolean {
  return value === "" || (/^\d+$/.test(value) && Number(value) <= 2147483647);
}
