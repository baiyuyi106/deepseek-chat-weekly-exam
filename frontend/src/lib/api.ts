import type {
  Account,
  BalanceResponse,
  ConversationDetail,
  ConversationSummary,
  ModelKey,
  TokenResponse,
  User,
} from "../types";
import { SseParser } from "./sse";

const TOKEN_KEY = "deepseek_chat_access_token";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function getStoredToken(): string | null {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function storeToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearStoredToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}

function errorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") {
    return detail;
  }
  if (detail && typeof detail === "object") {
    const message = (detail as Record<string, unknown>).message;
    if (typeof message === "string") {
      return message;
    }
  }
  return fallback;
}

async function readError(response: Response): Promise<ApiError> {
  let detail: unknown;
  try {
    const payload = (await response.json()) as { detail?: unknown };
    detail = payload.detail;
  } catch {
    detail = undefined;
  }
  const message = errorMessage(
    detail,
    response.status === 401
      ? "登录状态已失效，请重新登录"
      : `请求失败（${response.status}）`,
  );
  if (response.status === 401 && getStoredToken()) {
    window.dispatchEvent(new Event("deepseek-auth-expired"));
  }
  return new ApiError(response.status, message, detail);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "无法连接服务器，请检查网络或稍后重试");
  }
  if (!response.ok) {
    throw await readError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function register(payload: {
  display_name: string;
  email: string;
  password: string;
}): Promise<TokenResponse> {
  return request<TokenResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function login(payload: {
  email: string;
  password: string;
}): Promise<TokenResponse> {
  return request<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getMe(): Promise<User> {
  return request<User>("/auth/me");
}

export function getAccount(): Promise<Account> {
  return request<Account>("/account");
}

export function updateApiKey(apiKey: string): Promise<Account> {
  return request<Account>("/account/api-key", {
    method: "PUT",
    body: JSON.stringify({ api_key: apiKey }),
  });
}

export function getBalance(): Promise<BalanceResponse> {
  return request<BalanceResponse>("/account/balance");
}

export function listConversations(): Promise<ConversationSummary[]> {
  return request<ConversationSummary[]>("/conversations");
}

export function createConversation(
  modelKey: ModelKey,
): Promise<ConversationSummary> {
  return request<ConversationSummary>("/conversations", {
    method: "POST",
    body: JSON.stringify({ model_key: modelKey }),
  });
}

export function getConversation(id: string): Promise<ConversationDetail> {
  return request<ConversationDetail>(
    `/conversations/${encodeURIComponent(id)}`,
  );
}

export function renameConversation(
  id: string,
  title: string,
): Promise<ConversationSummary> {
  return request<ConversationSummary>(
    `/conversations/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ title }),
    },
  );
}

export function deleteConversation(id: string): Promise<void> {
  return request<void>(`/conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function streamChat(
  conversationId: string,
  payload: {
    content?: string;
    model: ModelKey;
    deep_thinking: boolean;
    web_search: boolean;
    regenerate?: boolean;
  },
  onEvent: (event: string, data: Record<string, unknown>) => void,
  signal?: AbortSignal,
): Promise<void> {
  return (async () => {
    const token = getStoredToken();
    let response: Response;
    try {
      response = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
          signal,
        },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw error;
      }
      throw new ApiError(0, "无法连接聊天服务，请稍后重试");
    }

    if (!response.ok) {
      throw await readError(response);
    }
    if (!response.body) {
      throw new ApiError(502, "服务器没有返回流式响应");
    }

    const parser = new SseParser();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        for (const event of parser.feed(decoder.decode(value, { stream: true }))) {
          onEvent(event.event, event.data);
        }
      }
      for (const event of parser.feed(decoder.decode())) {
        onEvent(event.event, event.data);
      }
      for (const event of parser.flush()) {
        onEvent(event.event, event.data);
      }
    } finally {
      reader.releaseLock();
    }
  })();
}

