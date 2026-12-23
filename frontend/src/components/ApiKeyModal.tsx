import { FormEvent, useState } from "react";
import { KeyRound, LoaderCircle, X } from "lucide-react";

import { ApiError, updateApiKey } from "../lib/api";
import type { Account } from "../types";

interface ApiKeyModalProps {
  account: Account;
  onClose: () => void;
  onSaved: (account: Account) => void;
}

export function ApiKeyModal({ account, onClose, onSaved }: ApiKeyModalProps) {
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const updated = await updateApiKey(apiKey.trim());
      onSaved(updated);
      onClose();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "保存失败，请稍后重试",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-key-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="icon-button modal-close" onClick={onClose} aria-label="关闭">
          <X size={19} />
        </button>
        <span className="modal-icon">
          <KeyRound size={22} />
        </span>
        <h2 id="api-key-title">更换 DeepSeek API Key</h2>
        <p>
          Key 会使用 Fernet 加密后保存，页面与接口只显示末四位。
          {account.api_key_last_four && ` 当前末四位：${account.api_key_last_four}`}
        </p>
        <form onSubmit={handleSubmit} className="modal-form">
          <label>
            <span>新的 API Key</span>
            <input
              type="password"
              autoComplete="off"
              minLength={8}
              maxLength={512}
              required
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="sk-..."
              autoFocus
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving && <LoaderCircle className="spin" size={17} />}
              保存 Key
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

