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
