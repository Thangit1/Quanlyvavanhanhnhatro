export type IntegrationKind = "EMAIL" | "ZALO" | "WEB_PUSH" | "PAYMENT" | "AI";

export type IntegrationConfiguration = {
  kind: IntegrationKind;
  provider: string;
  environment: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  status: string;
  version: number;
  secretsConfigured: Record<string, boolean>;
  secretStoreWritable: boolean;
  /** PLATFORM: đang dùng mặc định của hệ thống; CUSTOM: cấu hình riêng của chủ nhà. */
  source?: "PLATFORM" | "CUSTOM";
  /** Hệ thống đã khai báo mặc định cho nhóm này (biến PLATFORM_* trên máy chủ). */
  platformAvailable?: boolean;
  /** Cho phép chủ nhà cấu hình riêng (Web Push luôn dùng của hệ thống). */
  customAllowed?: boolean;
  /** Đã bật và đủ thông tin để chạy. */
  ready?: boolean;
  lastCheckedAt?: string;
  resultCode?: string;
  capabilities?: Record<string, unknown>;
};

export type IntegrationOperation = {
  status: string;
  resultCode: string;
  providerReference?: string;
  capabilities?: Record<string, unknown>;
};

export type ZaloTemplate = {
  template_id: string;
  name: string;
  status: string;
};

export type IntegrationSavePayload = {
  provider: string;
  environment: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  secrets: Record<string, string>;
  version: number;
};

export type AiSuggestionRequest = {
  text: string;
  consent: boolean;
  purpose: string;
};

export type AiSuggestion = {
  content: string;
  resultCode?: string;
  mode: string;
};
