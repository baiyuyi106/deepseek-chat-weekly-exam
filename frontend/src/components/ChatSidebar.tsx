import { FormEvent, useEffect, useState } from "react";
import {
  Check,
  KeyRound,
  LogOut,
  MessageSquarePlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import type { Account, ConversationSummary } from "../types";

interface ChatSidebarProps {
  open: boolean;
  account: Account | null;
  balanceLabel: string;
  conversations: ConversationSummary[];
  activeId: string | null;
  disabled: boolean;
  onClose: () => void;
  onNewConversation: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenApiKey: () => void;
  onLogout: () => void;
}

export function ChatSidebar({
  open,
  account,
  balanceLabel,
  conversations,
  activeId,
  disabled,
  onClose,
  onNewConversation,
  onSelect,
  onRename,
  onDelete,
  onOpenApiKey,
  onLogout,
}: ChatSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  useEffect(() => {
    if (!open) {
      setEditingId(null);
    }
  }, [open]);

  function beginRename(conversation: ConversationSummary) {
    setEditingId(conversation.id);
    setEditingTitle(conversation.title);
  }

  async function submitRename(
    event: FormEvent<HTMLFormElement>,
    id: string,
  ) {
    event.preventDefault();
    const title = editingTitle.trim();
    if (!title) {
      return;
    }
    await onRename(id, title);
    setEditingId(null);
  }

  return (
    <>
      <div
        className={`sidebar-scrim ${open ? "sidebar-scrim--visible" : ""}`}
        onClick={onClose}
      />
      <aside className={`chat-sidebar ${open ? "chat-sidebar--open" : ""}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="brand-mark">D</span>
            <div>
              <strong>DeepSeek</strong>
              <small>AI Assistant</small>
            </div>
          </div>
          <button
            className="icon-button mobile-close"
            onClick={onClose}
            aria-label="关闭侧栏"
          >
            <X size={19} />
          </button>
        </div>

        <button
          className="new-chat-button"
          onClick={onNewConversation}
          disabled={disabled}
        >
          <Plus size={18} />
          新建对话
        </button>

        <div className="conversation-section">
          <p className="sidebar-label">最近会话</p>
          <div className="conversation-list">
            {conversations.length === 0 && (
              <div className="conversation-empty">
                <MessageSquarePlus size={20} />
                <span>还没有会话</span>
              </div>
            )}
            {conversations.map((conversation) => (
              <div
                key={conversation.id}
                className={`conversation-item ${
                  conversation.id === activeId
                    ? "conversation-item--active"
                    : ""
                }`}
                onClick={() => !editingId && onSelect(conversation.id)}
              >
                {editingId === conversation.id ? (
                  <form
                    className="rename-form"
                    onSubmit={(event) => submitRename(event, conversation.id)}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <input
                      value={editingTitle}
                      onChange={(event) => setEditingTitle(event.target.value)}
                      maxLength={80}
                      autoFocus
                      aria-label="会话名称"
                    />
                    <button type="submit" aria-label="确认重命名">
                      <Check size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="取消重命名"
                    >
                      <X size={15} />
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="conversation-title">
                      {conversation.title}
                    </span>
                    <div className="conversation-actions">
                      <button
                        onClick={(event) => {
                          event.stopPropagation();
                          beginRename(conversation);
                        }}
                        disabled={disabled}
                        aria-label={`重命名 ${conversation.title}`}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={(event) => {
                          event.stopPropagation();
                          void onDelete(conversation.id);
                        }}
                        disabled={disabled}
                        aria-label={`删除 ${conversation.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="sidebar-account">
          <div className="account-row">
            <span className="account-avatar">
              {account?.display_name.slice(0, 1).toUpperCase() || "U"}
            </span>
            <div className="account-copy">
              <strong>{account?.display_name || "未登录"}</strong>
              <small>
                {account?.api_key_configured
                  ? `API Key ····${account.api_key_last_four}`
                  : "尚未配置 API Key"}
              </small>
            </div>
            <button
              className="icon-button"
              onClick={onLogout}
              aria-label="退出登录"
            >
              <LogOut size={17} />
            </button>
          </div>
          <div className="account-balance">
            <span>余额</span>
            <strong>{balanceLabel}</strong>
          </div>
          <button className="change-key-button" onClick={onOpenApiKey}>
            <KeyRound size={15} />
            更换 API Key
          </button>
        </div>
      </aside>
    </>
  );
}

