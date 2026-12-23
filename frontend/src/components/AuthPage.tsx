import { FormEvent, useState } from "react";
import {
  ArrowRight,
  LoaderCircle,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";

import { ApiError, login, register, storeToken } from "../lib/api";
import type { User } from "../types";

interface AuthPageProps {
  mode: "login" | "register";
  onAuthenticated: (user: User) => void;
}

export function AuthPage({ mode, onAuthenticated }: AuthPageProps) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const isRegister = mode === "register";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = isRegister
        ? await register({
            display_name: displayName.trim(),
            email: email.trim(),
            password,
          })
        : await login({ email: email.trim(), password });
      storeToken(response.access_token);
      onAuthenticated(response.user);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "操作失败，请稍后重试",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-story" aria-label="产品介绍">
        <div className="auth-brand">
          <span className="brand-mark brand-mark--large">D</span>
          <span>DeepSeek Chat</span>
        </div>
        <div className="auth-story__content">
          <p className="eyebrow">清晰、快速、可追溯</p>
          <h1>让每一次对话，都更接近答案。</h1>
          <p className="auth-story__lead">
            支持流式 Markdown、深度思考、Context7 文档搜索，以及 Flash 与
            V4 Pro 模型灵活切换。
          </p>
          <div className="auth-feature-grid">
            <div>
              <MessageSquareText size={20} />
              <span>SSE 实时对话</span>
            </div>
            <div>
              <ShieldCheck size={20} />
              <span>用户 Key 加密保存</span>
            </div>
          </div>
        </div>
        <p className="auth-story__foot">Weekly Skills Assessment · 2026</p>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <p className="eyebrow">{isRegister ? "创建账户" : "欢迎回来"}</p>
          <h2>{isRegister ? "注册 DeepSeek" : "登录 DeepSeek"}</h2>
          <p className="auth-card__description">
            {isRegister
              ? "注册后即可保存会话、配置个人 API Key 并开始聊天。"
              : "使用邮箱和密码继续你的会话。"}
          </p>

          <form onSubmit={handleSubmit} className="auth-form">
            {isRegister && (
              <label>
                <span>显示名称</span>
                <input
                  autoComplete="name"
                  minLength={2}
                  maxLength={80}
                  required
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="例如：小明"
                />
              </label>
            )}
            <label>
              <span>邮箱</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
              />
            </label>
            <label>
              <span>密码</span>
              <input
                type="password"
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={8}
                maxLength={128}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="至少 8 位"
              />
            </label>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <ArrowRight size={18} />
              )}
              {isRegister ? "创建账户" : "登录"}
            </button>
          </form>

          <p className="auth-switch">
            {isRegister ? "已经有账户？" : "还没有账户？"}
            <a href={isRegister ? "/login" : "/register"}>
              {isRegister ? "直接登录" : "立即注册"}
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}

