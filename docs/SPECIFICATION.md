# DeepSeek 风格聊天页面规格设计

## 1. 来源与目标

本规格依据 `2601B第一周周考技能试题.docx`。项目目标是通过 vibe coding 方式交付一套可完整运行的 DeepSeek 风格聊天应用，同时提供可审查的规格、计划、Gitflow、PR 和 Docker 交付证据。

文档中的“makdow”按 Markdown 解释。第二、第三张嵌入图片描述“学生列表/新增学生”，与正文和第一张聊天界面参考图无关，判定为试题模板误嵌入内容，不纳入需求。第一张聊天界面图作为布局与交互参考。

## 2. 需求决策

| 主题 | 已确认或采用的决策 |
| --- | --- |
| 模型 API | 使用可配置的 DeepSeek/OpenAI 兼容接口；每个登录用户填写并更换自己的 API Key |
| 默认模型标识 | 界面显示 DeepSeek-V4.1-Flash，真实上游 ID 为 `deepseek-flash`；V4 Pro 为 `deepseek-v4-pro`。均可由环境变量覆盖 |
| 联网搜索 | 使用 Context7 `/v3/search`，由服务端使用环境变量中的 Context7 Key 调用 |
| 上下文边界 | Context7 是技术文档检索，不是通用新闻网页搜索；搜索层保持适配器化 |
| 数据库 | 生产环境使用 MySQL 8；自动化测试使用隔离的 SQLite 内存数据库 |
| 分支基线 | 原始试题 DOCX 作为 `main` 的初始化基线；此后 `main` 只接受 PR 合并 |
| 部署 | Docker Compose 仅编排前端、后端、数据库三个服务；Nginx 由前端镜像承载 |

## 3. 用户与主要流程

### 3.1 访客

访客可以注册账号或使用邮箱、密码登录。未认证用户不能访问会话或聊天接口。

### 3.2 已登录用户

1. 进入聊天主页，查看自己的会话列表。
2. 新建、选择、重命名或删除会话。
3. 在会话中切换 Flash / V4 Pro 模型。
4. 自主开启或关闭“深度思考”和“联网搜索”。
5. 发送消息并通过 SSE 实时接收回答。
6. 查看流式 Markdown、深度思考摘要、搜索来源、复制或重新生成回答。
7. 在账户区域填写/更换自己的 DeepSeek API Key，并查询兼容接口返回的余额。

## 4. 功能需求

### FR-01 注册与登录

- 注册字段：显示名称、邮箱、密码。
- 邮箱在系统内唯一，规范化后不区分大小写。
- 密码使用带随机盐的 `scrypt` 哈希，禁止明文保存。
- 登录成功返回带过期时间的 JWT Bearer Token。
- 所有会话、消息、账户接口必须校验 Token 和资源所有权。

### FR-02 用户 API Key 管理

- 用户通过账户设置提交 DeepSeek 兼容 API Key。
- Key 使用 Fernet 对称加密后保存；查询接口只返回末四位。
- 未配置 Key 时，普通聊天返回明确提示，搜索和会话管理仍可使用。
- 余额接口转发至 `{DEEPSEEK_API_BASE_URL}/user/balance`；上游不支持或调用失败时返回可读错误，不阻塞其他功能。

### FR-03 会话管理

- 列出当前用户的会话，按更新时间倒序。
- 新建会话时创建标题为“新对话”的空会话。
- 用户可以读取会话详情及全部消息。
- 用户可以将会话重命名为 1–80 个字符的标题。
- 用户可以删除自己的会话；删除会话级联删除消息。
- 首次发送消息且标题仍为“新对话”时，后端以用户提问的前 36 个字符自动生成标题。

### FR-04 SSE 流式对话

- 对话接口使用 `POST`，响应类型为 `text/event-stream`。
- 请求包含消息内容、模型、深度思考开关和联网搜索开关。
- 后端先保存用户消息，再连接上游流式接口。
- 事件类型固定为：`meta`、`sources`、`reasoning`、`delta`、`done`、`error`。
- 每个事件包含 JSON 数据并以空行结束。
- 客户端断开或上游失败时，已接收内容仍会保存，并记录可恢复的失败状态。
- 会话上下文按时间顺序发送给模型，最多保留最近 40 条消息。

### FR-05 Markdown 流式渲染

- 前端随 `delta` 事件增量追加文本，不等待完整回答。
- Markdown 支持 GFM 表格、列表、引用、链接和代码块。
- 原始 HTML 不执行，避免脚本注入。
- 不完整 Markdown 由渲染器安全处理，完成后再展示复制和重新生成操作。

### FR-06 深度思考

- 输入区提供独立开关。
- 开启时上游请求附加 `thinking: {"type": "enabled"}` 和可配置的 `reasoning_effort`。
- 上游返回 `reasoning_content` 时，前端以可折叠区域实时展示。
- 最终答案与思考内容分别持久化。

### FR-07 联网搜索

- 输入区提供独立开关。
- 开启后先调用 Context7 `GET /v3/search?query=...&type=json`。
- 搜索最多选取 5 条文档/代码证据，转换为包含标题、摘要、链接、库标识的来源列表。
- 来源先通过 `sources` SSE 事件发送，再被加入系统提示词约束模型回答。
- 无结果时继续普通对话并告知模型没有检索证据；网络错误、限流或 Key 无效时发出可读错误或降级说明。

### FR-08 模型切换

- 前端模型下拉框提供“DeepSeek-V4.1-Flash”和“DeepSeek-V4 Pro”。
- 实际模型 ID 来自 `DEEPSEEK_FLASH_MODEL` 与 `DEEPSEEK_PRO_MODEL`。
- 会话记录上次选择的模型，重新打开时恢复。
- 服务端只接受白名单中的模型键，不接受任意模型字符串。

### FR-09 消息操作

- 助手回答下方提供“复制”和“重新生成”。
- 重新生成不新增用户消息，删除当前最后一条助手回答并重新请求上游。
- 复制只复制最终回答，不包含思考内容和来源列表。

### FR-10 账户提示

- 左下角显示当前用户、API Key 末四位和可选余额。
- “更换 API Key”打开独立弹窗。
- 退出登录清除浏览器 Token。

## 5. API 契约

基础路径为 `/api`。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/health` | 健康检查 |
| POST | `/auth/register` | 注册并返回 Token |
| POST | `/auth/login` | 登录 |
| GET | `/auth/me` | 当前用户 |
| GET | `/account` | 账户与 Key 配置状态 |
| PUT | `/account/api-key` | 保存/更换加密 API Key |
| GET | `/account/balance` | 查询上游余额 |
| GET | `/conversations` | 会话列表 |
| POST | `/conversations` | 新建会话 |
| GET | `/conversations/{id}` | 会话详情和消息 |
| PATCH | `/conversations/{id}` | 重命名 |
| DELETE | `/conversations/{id}` | 删除 |
| POST | `/conversations/{id}/messages` | 发送消息/重新生成并建立 SSE 流 |

### 5.1 SSE 示例

```text
event: meta
data: {"conversation_id":"...","user_message_id":"...","assistant_message_id":"...","model":"flash"}

event: delta
data: {"content":"你好"}

event: done
data: {"message_id":"...","finish_reason":"stop"}
```

## 6. 数据模型

### users

`id`、`display_name`、`email`、`password_hash`、`api_key_encrypted`、`api_key_last_four`、`created_at`、`updated_at`。

### conversations

`id`、`user_id`、`title`、`model_key`、`created_at`、`updated_at`。

### messages

`id`、`conversation_id`、`role`、`content`、`reasoning_content`、`model_key`、`deep_thinking`、`web_search`、`sources_json`、`status`、`created_at`。

所有主键使用 UUID 字符串。`conversations.user_id`、`messages.conversation_id` 建索引和外键；用户删除时会话级联删除，会话删除时消息级联删除。

## 7. 非功能需求

- **安全**：密码哈希、API Key 加密、JWT 过期校验、资源所有权校验、CORS 白名单、Markdown 原始 HTML 禁用、密钥不入库源码。
- **可靠性**：上游超时、非 2xx、流中断和数据库失败均返回 SSE `error` 或结构化 HTTP 错误。
- **性能**：SSE 关闭代理缓冲；消息按倒序取最近记录后在内存中正序。
- **可维护性**：前端 API、状态和展示分离；后端采用路由、服务、仓储模型、外部客户端分层。
- **可部署性**：镜像使用非 root 后端用户；前端多阶段构建；健康检查覆盖后端和数据库；环境变量统一从 `.env` 注入。
- **可测试性**：后端使用内存数据库和模拟上游验证完整接口；前端对 SSE 解析器与构建进行验证。

## 8. 配置项

关键配置见 `.env.example`。`CONTEXT7_API_KEY`、数据库密码、JWT 密钥、Fernet 密钥只存在于本地 `.env` 或部署平台的 Secret 中。`.env*` 默认忽略，只允许提交 `.env.example`。

## 9. 验收标准

- 满分项均有实现和可核验证据，详见 `docs/REQUIREMENTS-TRACEABILITY.md`。
- 前后端测试通过，前端 TypeScript 构建通过，Docker Compose 配置可解析。
- Docker Compose 能启动前端、后端、数据库三容器，注册、登录、会话、流式聊天、深度思考、Context7 搜索和模型切换流程可操作。
- Git 历史体现每个任务从 `dev` 创建 `feature` 分支，完成后再合并到 `dev`；最终由 `dev` 向 `main` 提交 PR。

