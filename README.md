# DeepSeek 风格聊天应用

本项目严格按照 `2601B第一周周考技能试题.docx` 实现，采用 React、FastAPI、MySQL、SSE 和 Docker Compose。产品支持注册登录、SSE 流式对话、Markdown 流式渲染、会话管理、深度思考、联网搜索、Flash/V4 Pro 模型切换，以及用户自带 DeepSeek 兼容 API Key。

## 快速启动

1. 复制环境模板并填写本地配置：

   ```powershell
   Copy-Item .env.example .env
   ```

   `APP_SECRET_KEY` 应替换为随机长字符串；`APP_ENCRYPTION_KEY` 可留空，此时会基于 `APP_SECRET_KEY` 派生稳定的 Fernet 密钥。`CONTEXT7_API_KEY` 用于文档搜索。

2. 启动前端、后端和数据库三个容器：

   ```powershell
   docker compose up --build
   ```

3. 打开 `http://localhost:8080`，注册账号后进入“设置”填写自己的 DeepSeek 兼容 API Key。

后端接口文档位于 `http://localhost:8000/docs`。MySQL 数据由名为 `mysql_data` 的命名卷持久化。

## 搜索说明

“联网搜索”由 Context7 `/v3/search` 提供，检索的是 Context7 在线文档库，并在回答中展示可点击来源。通用新闻/网页搜索不是该接口的能力范围；搜索层采用适配器接口，后续可以在不改动聊天协议的情况下增加其他搜索提供方。

## 常用命令

```powershell
# 安装并运行后端测试
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend\tests

# 安装并验证前端
npm --prefix frontend install
npm --prefix frontend test
npm --prefix frontend run build

# 检查 Compose 配置
docker compose config

# 安装仓库本地 Git 钩子
pwsh ./scripts/install-git-hooks.ps1
```

## 文档

- [规格设计](docs/SPECIFICATION.md)
- [开发计划](docs/PLAN.md)
- [Gitflow 规范](docs/GITFLOW.md)
- [需求验收追踪](docs/REQUIREMENTS-TRACEABILITY.md)
- [验收记录](docs/ACCEPTANCE.md)

## 安全说明

用户 DeepSeek API Key 使用 Fernet 加密后存入数据库，接口只返回末四位。密钥、`.env`、日志和运行时数据库均不进入版本控制。`main` 基线提交只用于保存原始试题；后续代码必须经 `feature → dev → pull request → main` 流程交付。

