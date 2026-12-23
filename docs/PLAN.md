# 开发计划

## 1. 目标与里程碑

| 阶段 | 功能分支 | 交付物 | 退出条件 |
| --- | --- | --- | --- |
| M1 规格与流程 | `feature/01-architecture-docs` | 规格、计划、Gitflow、追踪矩阵、钩子、CI 草案 | 文档覆盖 100 分评分项，分支保护脚本可执行 |
| M2 项目骨架 | `feature/02-fullstack-foundation` | React/FastAPI 工程、MySQL 模型、配置、Docker 文件 | 前后端构建和健康检查通过 |
| M3 认证与模型配置 | `feature/03-auth-account` | 注册、登录、JWT、用户自带 Key、余额 | 用户隔离与加密测试通过 |
| M4 会话与流式聊天 | `feature/04-chat-streaming` | 会话 CRUD、SSE、深度思考、模型切换、Markdown | 模拟上游端到端测试通过 |
| M5 搜索与界面 | `feature/05-search-and-ui` | Context7 搜索、来源引用、完整聊天界面 | 搜索适配器测试和前端交互测试通过 |
| M6 部署与验收 | `feature/06-deployment-verification` | Compose、Dockerfile、CI、README、验收报告 | 本地测试、构建、Compose 配置和验收矩阵完成 |
| 交付 | `dev → main` PR | 合并后的受保护主分支 | PR 审查项、CI 结果和合并记录可追溯 |

每个功能分支都从最新 `dev` 创建，完成并通过检查后先合并回 `dev`。任何功能开发不直接在 `main` 或 `dev` 上提交。

## 2. 技术方案

### 2.1 后端

- Python 3.12、FastAPI、SQLAlchemy 2、PyMySQL。
- Rust/密码安全：标准库 `scrypt`；JWT 使用 PyJWT；上游与搜索使用 `httpx`。
- 数据库模型通过 SQLAlchemy 元数据初始化，生产容器等待 MySQL 健康后启动。
- 路由模块化：`auth`、`account`、`conversations`；外部服务封装为 DeepSeek Gateway 与 Search Provider。
- SSE 使用 `StreamingResponse`，定义稳定的 JSON 事件协议。

### 2.2 前端

- React 18、TypeScript、Vite。
- React Router 管理认证页和聊天页。
- `react-markdown` + `remark-gfm` 增量渲染；禁用原始 HTML。
- `fetch` + `ReadableStream` 解析 POST SSE。
- 使用本地组件状态维护会话、流式消息、来源、思考和错误；JWT 存于 localStorage。

### 2.3 搜索

- `SearchProvider` 抽象只暴露 `search(query)`。
- 主实现调用 Context7 `/v3/search`，Bearer Token 从服务端环境读取。
- 搜索结果统一为 `SourceItem`，供 SSE、数据库和提示词复用。

### 2.4 部署

- `backend/Dockerfile`：Python slim、非 root 用户、Uvicorn。
- `frontend/Dockerfile`：Node 构建阶段 + Nginx 运行阶段，Nginx 反向代理 `/api` 并关闭 SSE 缓冲。
- `docker-compose.yml`：`frontend`、`backend`、`mysql` 三服务，命名卷与健康检查。

## 3. 测试计划

### 3.1 后端自动化

- 注册：成功、重复邮箱、弱输入。
- 登录：成功、错误密码、未认证访问。
- 账户：Key 加密存储、仅返回末四位、用户隔离。
- 会话：列表、新建、详情、重命名、删除、跨用户拒绝。
- SSE：事件顺序、增量内容、思考内容、完成持久化、模拟中断/错误。
- 搜索：上下文注入、来源事件、无密钥/无结果处理。
- 模型：白名单校验和实际模型映射。

### 3.2 前端自动化

- SSE 分帧解析：跨 chunk、多事件、中文、错误事件。
- 关键视图 TypeScript 编译。
- 生产构建通过。

### 3.3 集成与部署

- `docker compose config` 校验。
- 构建前后端镜像。
- 启动 MySQL、后端、前端并执行健康检查和关键 API 冒烟。
- 在不使用真实用户 DeepSeek Key 的自动化测试中，以可控测试替身验证流式协议；Context7 使用隔离测试替身，部署环境使用真实 Key。

## 4. 风险与应对

| 风险 | 应对 |
| --- | --- |
| DeepSeek “Flash/V4 Pro”标识与公开模型名不一致 | 模型 ID 全部环境变量可配置，前端使用文档要求的显示名 |
| Context7 不是通用网页搜索 | 保持搜索提供方抽象，并在界面明确显示“文档搜索”；来源可点击 |
| 流式过程中连接断开 | 已接收内容落库，发出 `error` 事件；前端保留部分结果并允许重新生成 |
| 用户 API Key 泄露 | Fernet 加密、仅返回末四位、日志不打印 Key、`.env` 忽略 |
| Windows/PowerShell 与 Docker 路径差异 | 所有工具命令提供跨平台脚本；Docker 使用 Unix 路径 |
| 私有 GitHub 仓库的 Free 计划不能启用服务端规则 | 仓库内安装本地 `pre-commit`/`pre-push` 钩子并增加 CI；最终请用户决定开源或升级 |

## 5. 完成定义

- 所有评分项均有代码、测试或流程证据。
- `main`、`dev`、功能分支历史清晰，最终存在 `dev → main` PR。
- 不提交任何真实秘密。
- 运行文档可以让另一位开发者从零启动并验证。

