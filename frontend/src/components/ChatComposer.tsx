import { KeyboardEvent, useEffect, useRef } from "react";
import { ArrowUp, BrainCircuit, Globe2, Square } from "lucide-react";

import type { ModelKey } from "../types";

interface ChatComposerProps {
  draft: string;
  modelKey: ModelKey;
  deepThinking: boolean;
  webSearch: boolean;
  streaming: boolean;
  onDraftChange: (value: string) => void;
  onModelChange: (value: ModelKey) => void;
  onDeepThinkingChange: (value: boolean) => void;
  onWebSearchChange: (value: boolean) => void;
  onSend: () => void;
  onStop: () => void;
}

export function ChatComposer({
  draft,
  modelKey,
  deepThinking,
  webSearch,
  streaming,
  onDraftChange,
  onModelChange,
  onDeepThinkingChange,
  onWebSearchChange,
  onSend,
  onStop,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }
    textarea.style.height = "0px";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }, [draft]);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (!streaming && draft.trim()) {
        onSend();
      }
    }
  }

  return (
    <div className="composer-wrap">
      <div className="composer">
        <textarea
          ref={textareaRef}
          rows={1}
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="给 DeepSeek 发送消息"
          maxLength={20000}
          aria-label="消息内容"
        />
        <div className="composer-toolbar">
          <div className="composer-tools">
            <button
              type="button"
              className={`tool-toggle ${deepThinking ? "tool-toggle--active" : ""}`}
              onClick={() => onDeepThinkingChange(!deepThinking)}
              aria-pressed={deepThinking}
            >
              <BrainCircuit size={16} />
              深度思考
            </button>
            <button
              type="button"
              className={`tool-toggle ${webSearch ? "tool-toggle--active" : ""}`}
              onClick={() => onWebSearchChange(!webSearch)}
              aria-pressed={webSearch}
            >
              <Globe2 size={16} />
              联网搜索
            </button>
          </div>
          <div className="composer-submit">
            <select
              aria-label="选择模型"
              value={modelKey}
              onChange={(event) =>
                onModelChange(event.target.value as ModelKey)
              }
              disabled={streaming}
            >
              <option value="flash">DeepSeek-V4.1-Flash</option>
              <option value="pro">DeepSeek-V4 Pro</option>
            </select>
            {streaming ? (
              <button
                className="send-button send-button--stop"
                onClick={onStop}
                aria-label="停止生成"
              >
                <Square size={15} fill="currentColor" />
              </button>
            ) : (
              <button
                className="send-button"
                onClick={onSend}
                disabled={!draft.trim()}
                aria-label="发送消息"
              >
                <ArrowUp size={20} />
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="composer-note">内容由 AI 生成，请仔细甄别重要信息。</p>
    </div>
  );
}

