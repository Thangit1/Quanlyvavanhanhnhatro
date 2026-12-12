export interface ReportFilters {
  propertyIds?: number[];
  startDate: string;
  endDate: string;
  comparisonStartDate?: string;
  comparisonEndDate?: string;
}
export interface PropertyOption {
  id: number;
  name: string;
}
export interface ReportScope {
  propertyIds: number[];
  startDate: string;
  endDate: string;
}
export interface ChartPoint {
  label: string;
  value: number;
  secondaryValue: number | null;
  category: string | null;
}
export interface ReportAlert {
  code: string;
  severity: string;
  title: string;
  description: string;
  actionUrl: string;
}
export interface ReportOverview {
  scope: ReportScope;
  availableProperties: PropertyOption[];
  summary: Record<string, number>;
  comparison: Record<string, number | null>;
  roomStatus: ChartPoint[];
  revenueTrend: ChartPoint[];
  operationalAlerts: ReportAlert[];
  updatedAt: string;
}
// AdminReportRepository.map converts SQL aliases to camelCase before serialization.
export interface OccupancyReportDetail {
  propertyName: string | null;
  totalRooms: number | null;
  occupiedRooms: number | null;
  vacantRooms: number | null;
  maintenanceRooms: number | null;
  inactiveRooms: number | null;
  occupancyRate: number | null;
  averageRoomRent: number | null;
}
export interface PropertyOccupancy {
  propertyName: string | null;
  occupancyRate: number | null;
}
export interface ReportData<TDetail = Record<string, unknown>> {
  reportType: string;
  scope: ReportScope;
  summary: Record<string, number>;
  trend: ChartPoint[];
  breakdown: ChartPoint[];
  details: TDetail[];
  updatedAt: string;
}
export interface ExportJob {
  id: number;
  reportType: string;
  format: string;
  status: string;
  fileName: string | null;
  fileSize: number | null;
  expiresAt: string | null;
  createdAt: string;
  completedAt: string | null;
  errorMessage: string | null;
}
