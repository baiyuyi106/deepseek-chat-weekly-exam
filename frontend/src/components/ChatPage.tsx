import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Menu, PanelLeftClose, Sparkles } from "lucide-react";

import {
  ApiError,
  clearStoredToken,
  createConversation,
  deleteConversation,
  getAccount,
  getBalance,
  getConversation,
  listConversations,
  renameConversation,
  streamChat,
} from "../lib/api";
import type {
  Account,
  BalanceResponse,
  ConversationDetail,
  ConversationSummary,
  Message,
  ModelKey,
  User,
} from "../types";
import { ApiKeyModal } from "./ApiKeyModal";
import { ChatComposer } from "./ChatComposer";
import { ChatMessage } from "./ChatMessage";
import { ChatSidebar } from "./ChatSidebar";

interface ChatPageProps {
  user: User;
  onLogout: () => void;
}

const suggestions = [
  "帮我制定一份昆明三天旅游规划",
  "用 FastAPI 实现 SSE 流式响应",
  "解释 React 中流式 Markdown 的渲染思路",
];

function formatBalance(balance: BalanceResponse | null): string {
  const info = balance?.balance_infos?.[0];
  if (!info) {
    return "--";
  }
  return `${info.currency || "CNY"} ${info.total_balance || "--"}`;
}

function tempId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ChatPage({ user, onLogout }: ChatPageProps) {
  const [account, setAccount] = useState<Account | null>({
    id: user.id,
    display_name: user.display_name,
    email: user.email,
    api_key_configured: user.api_key_configured,
    api_key_last_four: user.api_key_last_four,
  });
  const [balance, setBalance] = useState<BalanceResponse | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversation, setActiveConversation] =
    useState<ConversationDetail | null>(null);
  const [draft, setDraft] = useState("");
  const [modelKey, setModelKey] = useState<ModelKey>("flash");
  const [deepThinking, setDeepThinking] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [pageError, setPageError] = useState("");
  const abortControllerRef = useRef<AbortController | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const activeId = activeConversation?.id ?? null;
  const balanceLabel = useMemo(() => formatBalance(balance), [balance]);
  const latestMessage = activeConversation?.messages.at(-1);

  const refreshConversations = useCallback(async () => {
    const items = await listConversations();
    setConversations(items);
    return items;
  }, []);

  const refreshBalance = useCallback(async (configured: boolean) => {
    if (!configured) {
      setBalance(null);
      return;
    }
    try {
      setBalance(await getBalance());
    } catch {
      setBalance(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([getAccount(), listConversations()])
      .then(([accountResult, conversationResult]) => {
        if (!active) {
          return;
        }
        setAccount(accountResult);
        setConversations(conversationResult);
        void refreshBalance(accountResult.api_key_configured);
      })
      .catch((error: unknown) => {
        if (active) {
          setPageError(
            error instanceof ApiError ? error.message : "加载聊天数据失败",
          );
        }
      });

    const handleExpired = () => onLogout();
    window.addEventListener("deepseek-auth-expired", handleExpired);
    return () => {
      active = false;
      window.removeEventListener("deepseek-auth-expired", handleExpired);
      abortControllerRef.current?.abort();
    };
  }, [onLogout, refreshBalance]);

  useEffect(() => {
    const container = chatScrollRef.current;
    if (!container) {
      return;
    }
    container.scrollTo({
      top: container.scrollHeight,
      behavior: streaming ? "auto" : "smooth",
    });
  }, [
    activeId,
    latestMessage?.id,
    latestMessage?.content,
    latestMessage?.reasoning_content,
    streaming,
  ]);

  async function selectConversation(id: string) {
    if (streaming || id === activeId) {
      setSidebarOpen(false);
      return;
    }
    setPageError("");
    try {
      const detail = await getConversation(id);
      setActiveConversation(detail);
      setModelKey(detail.model_key);
      const lastUserMessage = [...detail.messages]
        .reverse()
        .find((message) => message.role === "user");
      setDeepThinking(lastUserMessage?.deep_thinking ?? false);
      setWebSearch(lastUserMessage?.web_search ?? false);
      setSidebarOpen(false);
    } catch (error) {
      setPageError(
        error instanceof ApiError ? error.message : "加载会话失败",
      );
    }
  }

  async function handleNewConversation() {
    if (streaming) {
      return;
    }
    setPageError("");
    try {
      const created = await createConversation(modelKey);
      setConversations((current) => [created, ...current]);
      setActiveConversation({ ...created, messages: [] });
      setSidebarOpen(false);
    } catch (error) {
      setPageError(
        error instanceof ApiError ? error.message : "新建会话失败",
      );
    }
  }

  async function handleRename(id: string, title: string) {
    try {
      const updated = await renameConversation(id, title);
      setConversations((current) =>
        current.map((item) => (item.id === id ? updated : item)),
      );
      setActiveConversation((current) =>
        current?.id === id ? { ...current, title: updated.title } : current,
      );
    } catch (error) {
      setPageError(error instanceof ApiError ? error.message : "重命名失败");
    }
  }

  async function handleDelete(id: string) {
    if (streaming) {
      return;
    }
    const confirmed = window.confirm("确定要删除这个会话及其全部消息吗？");
    if (!confirmed) {
      return;
    }
    try {
      await deleteConversation(id);
      const remaining = conversations.filter((item) => item.id !== id);
      setConversations(remaining);
      if (activeId === id) {
        if (remaining[0]) {
          const next = await getConversation(remaining[0].id);
          setActiveConversation(next);
          setModelKey(next.model_key);
        } else {
          setActiveConversation(null);
        }
      }
    } catch (error) {
      setPageError(error instanceof ApiError ? error.message : "删除会话失败");
    }
  }

  function updateStreamingMessage(
    assistantId: string,
    updater: (message: Message) => Message,
  ) {
    setActiveConversation((current) => {
      if (!current) {
        return current;
      }
      return {
        ...current,
        messages: current.messages.map((message) =>
          message.id === assistantId ? updater(message) : message,
        ),
      };
    });
  }

  async function prepareConversation(targetId: string | null): Promise<string> {
    if (targetId) {
      return targetId;
    }
    const created = await createConversation(modelKey);
    const detail: ConversationDetail = { ...created, messages: [] };
    setConversations((current) => [created, ...current]);
    setActiveConversation(detail);
    return created.id;
  }

  async function runStream(
    content: string | undefined,
    regenerate: boolean,
  ) {
    if (streaming) {
      return;
    }
    if (!account?.api_key_configured) {
      setPageError("请先点击左下角“更换 API Key”配置你自己的 DeepSeek Key");
      setApiKeyModalOpen(true);
      return;
    }

    setPageError("");
    setStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let conversationId = activeId;

    try {
      conversationId = await prepareConversation(conversationId);
      const base = await getConversation(conversationId);
      const existingMessages = [...base.messages];
      if (regenerate && existingMessages.at(-1)?.role === "assistant") {
        existingMessages.pop();
      }

      const userTempId = tempId("user");
      let assistantTempId = tempId("assistant");
      const now = new Date().toISOString();
      const additions: Message[] = [];
      if (!regenerate) {
        additions.push({
          id: userTempId,
          role: "user",
          content: content || "",
          reasoning_content: null,
          model_key: modelKey,
          deep_thinking: deepThinking,
          web_search: webSearch,
          sources: [],
          status: "completed",
          created_at: now,
        });
      }
      additions.push({
        id: assistantTempId,
        role: "assistant",
        content: "",
        reasoning_content: null,
        model_key: modelKey,
        deep_thinking: deepThinking,
        web_search: webSearch,
        sources: [],
        status: "streaming",
        created_at: now,
      });
      setActiveConversation({
        ...base,
        model_key: modelKey,
        messages: [...existingMessages, ...additions],
      });

      await streamChat(
        conversationId,
        {
          content: content ?? undefined,
          model: modelKey,
          deep_thinking: deepThinking,
          web_search: webSearch,
          regenerate,
        },
        (event, data) => {
          if (event === "meta") {
            const nextAssistantId = String(data.assistant_message_id || "");
            if (nextAssistantId) {
              const previousId = assistantTempId;
              assistantTempId = nextAssistantId;
              setActiveConversation((current) => {
                if (!current) {
                  return current;
                }
                return {
                  ...current,
                  messages: current.messages.map((message) => {
                    if (message.id === previousId) {
                      return { ...message, id: nextAssistantId };
                    }
                    if (message.id === userTempId && data.user_message_id) {
                      return { ...message, id: String(data.user_message_id) };
                    }
                    return message;
                  }),
                };
              });
            }
          } else if (event === "sources") {
            const items = Array.isArray(data.items) ? data.items : [];
            updateStreamingMessage(assistantTempId, (message) => ({
              ...message,
              sources: items as Message["sources"],
              error:
                typeof data.notice === "string" && data.notice
                  ? data.notice
                  : message.error,
            }));
          } else if (event === "reasoning") {
            const chunk = String(data.content || "");
            updateStreamingMessage(assistantTempId, (message) => ({
              ...message,
              reasoning_content: `${message.reasoning_content || ""}${chunk}`,
            }));
          } else if (event === "delta") {
            const chunk = String(data.content || "");
            updateStreamingMessage(assistantTempId, (message) => ({
              ...message,
              content: `${message.content}${chunk}`,
            }));
          } else if (event === "error") {
            const messageText =
              typeof data.message === "string" ? data.message : "生成回答失败";
            updateStreamingMessage(assistantTempId, (message) => ({
              ...message,
              status: "failed",
              error: messageText,
            }));
          } else if (event === "done") {
            updateStreamingMessage(assistantTempId, (message) => ({
              ...message,
              status: "completed",
            }));
          }
        },
        controller.signal,
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setActiveConversation((current) => {
          if (!current) {
            return current;
          }
          return {
            ...current,
            messages: current.messages.map((message) =>
              message.status === "streaming"
                ? { ...message, status: "cancelled" }
                : message,
            ),
          };
        });
      } else {
        setPageError(
          error instanceof ApiError ? error.message : "发送消息失败",
        );
      }
    } finally {
      abortControllerRef.current = null;
      setStreaming(false);
      try {
        await refreshConversations();
        if (conversationId) {
          const detail = await getConversation(conversationId);
          setActiveConversation(detail);
          setModelKey(detail.model_key);
          const lastUserMessage = [...detail.messages]
            .reverse()
            .find((message) => message.role === "user");
          setDeepThinking(lastUserMessage?.deep_thinking ?? false);
          setWebSearch(lastUserMessage?.web_search ?? false);
        }
      } catch {
        // Keep the locally rendered conversation if a refresh fails.
      }
    }
  }

  function handleSend() {
    const content = draft.trim();
    if (!content || streaming) {
      return;
    }
    setDraft("");
    void runStream(content, false);
  }

  function handleRegenerate() {
    if (
      streaming ||
      !activeConversation?.messages.some((message) => message.role === "user")
    ) {
      return;
    }
    void runStream(undefined, true);
  }

  function handleStop() {
    abortControllerRef.current?.abort();
  }

  async function handleApiKeySaved(updated: Account) {
    setAccount(updated);
    setPageError("");
    await refreshBalance(updated.api_key_configured);
  }

  function handleLogout() {
    abortControllerRef.current?.abort();
    clearStoredToken();
    onLogout();
  }

  const messages = activeConversation?.messages ?? [];
  const lastAssistantId = [...messages]
    .reverse()
    .find((message) => message.role === "assistant")?.id;
  const canRegenerate =
    !streaming &&
    Boolean(lastAssistantId) &&
    messages.some((message) => message.role === "user");

  return (
    <main className="chat-layout">
      <ChatSidebar
        open={sidebarOpen}
        account={account}
        balanceLabel={balanceLabel}
        conversations={conversations}
        activeId={activeId}
        disabled={streaming}
        onClose={() => setSidebarOpen(false)}
        onNewConversation={() => void handleNewConversation()}
        onSelect={(id) => void selectConversation(id)}
        onRename={handleRename}
        onDelete={handleDelete}
        onOpenApiKey={() => setApiKeyModalOpen(true)}
        onLogout={handleLogout}
      />

      <section className="chat-main">
        <header className="chat-topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setSidebarOpen(true)}
              aria-label="打开会话列表"
            >
              <Menu size={21} />
            </button>
            <div>
              <strong>{activeConversation?.title || "DeepSeek Chat"}</strong>
              <span>
                {modelKey === "flash"
                  ? "DeepSeek-V4.1-Flash"
                  : "DeepSeek-V4 Pro"}
              </span>
            </div>
          </div>
          <button
            className="desktop-sidebar-button"
            onClick={() => setSidebarOpen((current) => !current)}
            aria-label="切换侧栏"
          >
            <PanelLeftClose size={18} />
          </button>
        </header>

        {pageError && (
          <div className="page-alert" role="alert">
            {pageError}
            <button onClick={() => setPageError("")} aria-label="关闭提示">
              ×
            </button>
          </div>
        )}

        <div
          ref={chatScrollRef}
          className={`chat-scroll ${
            messages.length === 0 ? "chat-scroll--empty" : ""
          }`}
        >
          {messages.length === 0 ? (
            <section className="welcome-panel">
              <span className="welcome-mark">D</span>
              <p className="eyebrow">
                <Sparkles size={15} />
                DeepSeek 风格智能助手
              </p>
              <h1>有什么可以帮你？</h1>
              <p>
                选择模型，按需开启深度思考或 Context7
                文档搜索，然后开始对话。
              </p>
              <div className="suggestion-grid">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} onClick={() => setDraft(suggestion)}>
                    {suggestion}
                    <span>→</span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="message-list">
              {messages.map((message) => (
                <ChatMessage
                  key={message.id}
                  message={message}
                  streaming={streaming}
                  canRegenerate={
                    canRegenerate && message.id === lastAssistantId
                  }
                  onRegenerate={handleRegenerate}
                />
              ))}
            </div>
          )}
        </div>

        <ChatComposer
          draft={draft}
          modelKey={modelKey}
          deepThinking={deepThinking}
          webSearch={webSearch}
          streaming={streaming}
          onDraftChange={setDraft}
          onModelChange={setModelKey}
          onDeepThinkingChange={setDeepThinking}
          onWebSearchChange={setWebSearch}
          onSend={handleSend}
          onStop={handleStop}
        />
      </section>

      {apiKeyModalOpen && account && (
        <ApiKeyModal
          account={account}
          onClose={() => setApiKeyModalOpen(false)}
          onSaved={(updated) => void handleApiKeySaved(updated)}
        />
      )}
    </main>
  );
}

