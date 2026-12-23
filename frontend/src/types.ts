export type ModelKey = "flash" | "pro";

export interface User {
  id: string;
  display_name: string;
  email: string;
  api_key_configured: boolean;
  api_key_last_four: string | null;
  created_at?: string;
}

export interface Account {
  id: string;
  display_name: string;
  email: string;
  api_key_configured: boolean;
  api_key_last_four: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface ConversationSummary {
  id: string;
  title: string;
  model_key: ModelKey;
  created_at: string;
  updated_at: string;
}

export interface SourceItem {
  title: string;
  url: string;
  snippet: string;
  library_id: string | null;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning_content: string | null;
  model_key: ModelKey | null;
  deep_thinking: boolean;
  web_search: boolean;
  sources: SourceItem[];
  status: "streaming" | "completed" | "failed" | "cancelled";
  created_at: string;
  error?: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: Message[];
}

export interface BalanceResponse {
  is_available?: boolean;
  balance_infos?: Array<{
    currency?: string;
    total_balance?: string;
    granted_balance?: string;
    topped_up_balance?: string;
  }>;
  [key: string]: unknown;
}

