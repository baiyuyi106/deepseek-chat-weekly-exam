# 验收记录

## 1. 验证环境

- Windows PowerShell 7
- Git 2.55
- Node.js 22.22.3、npm 10.9.8
- Python 3.12.8
- Docker 29.9.2、Docker Compose
- MySQL 8.4 容器

## 2. 自动化测试

### 后端

```text
.\.venv\Scripts\python.exe -m pytest backend\tests -q
15 passed
```

完整后端测试连续运行 5 次，结果均为 `15 passed`。

覆盖：

- 健康检查和数据库连接
- 注册、登录、JWT、重复邮箱、错误密码、未认证拒绝
- 用户 API Key 加密存储、仅返回末四位
- 会话列表、新建、详情、重命名、删除、跨用户隔离
- SSE `meta/reasoning/delta/done/error` 事件
- 深度思考请求参数、模型白名单与模型 ID 映射
- Context7 来源注入、文档来源事件、来源去重
- 上游错误与部分回答落库
- 重新生成替换上一条助手回答
- SSE 终态在发送 `done/error` 前完成落库并关闭独立数据库会话
- DeepSeek 兼容 SSE 解析器

### 前端

```text
npm test -- --run
Test Files  3 passed
Tests       5 passed

npm run build
✓ built
```

覆盖：

- 未登录重定向到登录页
- SSE 跨 chunk、中文、多事件、末尾 flush、CRLF 分块边界
- 空回答失败状态不再永久显示加载动画
- TypeScript 严格检查与 Vite 生产构建

## 3. Docker Compose 验收

```text
docker compose config --quiet
docker compose up --build -d
```

最终三个服务均处于健康状态：

```text
backend   healthy   8000/tcp
frontend  healthy   80/tcp -> host 8080
mysql     healthy   3306/tcp
```

生产路径冒烟结果：

- `GET http://127.0.0.1:8080/` 返回 200
- `GET http://127.0.0.1:8000/api/health` 返回
  `{"status":"ok","database":"ok"}`
- 通过 Nginx `/api` 代理注册用户成功
- 用户 Key 保存后接口只返回末四位
- 新建、重命名会话成功
- 真实 Context7 `/v3/search` 在容器环境中返回 FastAPI SSE 文档来源
- 生产 SSE 响应包含 `meta`、`sources` 和错误/完成事件
- 无效 DeepSeek Key 时页面显示明确失败提示，不残留加载动画

## 4. 成功流式回答验证

为了检查无 Key 测试环境下的完整成功界面，使用 `scripts/verification/mock_deepseek.py` 作为仅验证用途的 OpenAI 兼容上游：

- 深度思考内容流式输出并持久化
- Markdown 标题、列表和代码块渲染
- Context7 4 条来源卡片展示
- 模型服务域名为可覆盖配置
- 余额 `CNY 12.34` 正常显示
- 自动滚动到回答底部
- 复制与重新生成按钮可见

验证结束后已停止模拟服务，并将本地配置恢复为
`DEEPSEEK_API_BASE_URL=https://api.deepseek.com/v1`。

随后使用页面中用户自行保存的 Key 完成了真实 DeepSeek 上游联调，详见下一节。应用不会内置或提交任何 DeepSeek Key。

## 4.1 真实 DeepSeek 模型映射核验

使用页面中用户自行保存的 Key 调用真实 `GET /v1/models` 返回 HTTP 200，可用模型包括：

```text
deepseek-flash
deepseek-v4-pro
```

因此 Flash 的上游模型映射已修正为 `deepseek-flash`，界面仍按试题参考图显示“DeepSeek-V4.1-Flash”。

通过生产 Nginx → FastAPI → DeepSeek 链路重新生成“你好？”会话后：

- HTTP 状态为 200
- SSE 事件为 `meta`、43 个 `delta`、`done`
- 助手消息状态为 `completed`
- 回答成功落库并在页面显示

## 5. 视觉验收

使用无头 Edge 在 1440×900 视口检查：

- 登录/注册页
- 空白聊天欢迎页
- 包含深度思考、Context7 来源和 Markdown 回答的会话页
- 空回答失败状态

检查结果：字体、布局、按钮、侧栏、来源卡片和输入区无重叠或横向溢出；长会话标题正确截断。

## 6. 已知平台限制

GitHub Free 的私有仓库不支持服务端 ruleset/branch protection。仓库内已提供：

- `pre-commit`：禁止直接提交到 `main`
- `pre-push`：禁止直接推送 `main`
- CI：对 PR 和 `dev` 执行测试、构建与 Compose 校验

如果仓库改为公开或升级 GitHub 计划，应直接启用服务端规则：禁止删除、禁止强推、必须 PR、必须通过 CI。

