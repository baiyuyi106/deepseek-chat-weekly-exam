import { useState } from "react";
import {
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronUp,
  Clipboard,
  ExternalLink,
  RefreshCw,
  Search,
  UserRound,
} from "lucide-react";

import type { Message } from "../types";
import { MarkdownContent } from "./MarkdownContent";

interface ChatMessageProps {
  message: Message;
  streaming: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
}

export function ChatMessage({
  message,
  streaming,
  canRegenerate,
  onRegenerate,
}: ChatMessageProps) {
  const [reasoningOpen, setReasoningOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === "assistant";

  async function copyContent() {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  if (!isAssistant) {
    return (
      <article className="message-row message-row--user">
        <div className="user-message">
          <div className="message-avatar message-avatar--user">
            <UserRound size={17} />
          </div>
          <div className="user-bubble">{message.content}</div>
        </div>
      </article>
    );
  }

  const isGenerating = message.status === "streaming" && streaming;

  return (
    <article className="message-row message-row--assistant">
      <div className="assistant-mark">D</div>
      <div className="assistant-column">
        {message.deep_thinking && message.reasoning_content && (
          <section className="reasoning-card">
            <button
              className="reasoning-header"
              onClick={() => setReasoningOpen((current) => !current)}
              aria-expanded={reasoningOpen}
            >
              <span>
                <BrainCircuit size={16} />
                已深度思考
              </span>
              {reasoningOpen ? (
                <ChevronUp size={16} />
              ) : (
                <ChevronDown size={16} />
              )}
            </button>
            {reasoningOpen && (
              <div className="reasoning-content">
                {message.reasoning_content}
              </div>
            )}
          </section>
        )}

        {message.web_search && message.sources.length > 0 && (
          <section className="sources-card">
            <div className="sources-title">
              <Search size={15} />
              <span>Context7 文档来源</span>
            </div>
            <div className="source-grid">
              {message.sources.map((source, index) => (
                <a
                  key={`${source.url}-${source.title}`}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="source-item"
                >
                  <span className="source-index">[{index + 1}]</span>
                  <div>
                    <strong>{source.title}</strong>
                    <p>{source.snippet}</p>
                  </div>
                  <ExternalLink size={14} />
                </a>
              ))}
            </div>
          </section>
        )}

        <div className="assistant-content">
          {message.content ? (
            <MarkdownContent content={message.content} />
          ) : message.status === "streaming" ? (
            <div className="typing-state">
              <span />
              <span />
              <span />
            </div>
          ) : (
            <p className="empty-answer-state">
              {message.status === "failed"
                ? "本次生成失败，请检查 API Key 或稍后重试。"
                : "本次回答未生成内容。"}
            </p>
          )}
          {isGenerating && message.content && <span className="stream-caret" />}
        </div>

        {(message.error ||
          (message.status === "failed" && !message.content)) && (
          <p className="message-error" role="alert">
            {message.error ||
              "模型服务没有返回可用内容，请检查 API Key 配置后重新生成。"}
          </p>
        )}

        {!isGenerating && message.content && (
          <div className="message-actions">
            <button onClick={copyContent}>
              {copied ? <Check size={15} /> : <Clipboard size={15} />}
              {copied ? "已复制" : "复制"}
            </button>
            <button onClick={onRegenerate} disabled={!canRegenerate}>
              <RefreshCw size={15} />
              重新生成
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

