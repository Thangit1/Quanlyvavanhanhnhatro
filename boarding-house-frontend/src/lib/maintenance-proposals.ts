export const proposalLabels: Record<string, string> = {
  ACTIVE: "Hoạt động",
  INACTIVE: "Ngừng hoạt động",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
  RECEIVED: "Đã nhận vật tư",
  OWNER: "Chủ nhà",
  TENANT: "Người thuê",
  SHARED: "Chia sẻ",
  PENDING_REVIEW: "Chờ xác định",
  LABOR: "Nhân công",
  MATERIAL: "Vật tư",
  EXTERNAL_SERVICE: "Dịch vụ ngoài",
  OTHER: "Khác",
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  URGENT: "Khẩn cấp",
  LEGACY_TOTAL: "Tổng chi phí cũ (không cộng dồn các phiên bản)",
  ADDITIONAL: "Khoản đề xuất độc lập",
};
export function positiveId(value: unknown): number | undefined {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}
export function operationsLink(
  tab: "costs" | "approvals",
  maintenanceId: number,
) {
  return `/admin/maintenance/assets?tab=${tab}&maintenanceId=${maintenanceId}`;
}
export type ProposalItem = {
  name: string;
  quantity: number;
  unit?: string;
  unit_price?: number | null;
  amount?: number | null;
  reason?: string;
  cost_type?: string;
};
export type MaintenanceProposal = {
  id: number;
  task_id: number;
  property_id: number;
  room_code?: string;
  property_name: string;
  code: string;
  name: string;
  version: number;
  status: string;
  note?: string;
  requester?: string;
  created_at?: string;
  amount?: number | null;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  approved_amount?: number | null;
  paid_amount?: number | null;
  proposal_kind?: string;
  can_review?: boolean;
  can_approve?: boolean;
  approval_blocker?: string;
  review_note?: string;
  line_items?: ProposalItem[];
  labor_cost?: number;
  material_cost?: number;
  external_service_cost?: number;
  other_cost?: number;
};
export type ProposalPage = {
  rows: MaintenanceProposal[];
  totalElements: number;
  totalPages: number;
  page: number;
  canWrite: boolean;
  canApprove: boolean;
};
