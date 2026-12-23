# 需求验收追踪矩阵

| 文档评分项 | 分值 | 实现位置 | 验证证据 |
| --- | ---: | --- | --- |
| React 前端 | 5 | `frontend/` | `npm run build`、前端测试 |
| FastAPI 后端 | 同上 | `backend/app/` | Pytest、OpenAPI |
| MySQL | 同上 | `backend/app/models.py`、Compose | Compose 健康检查与数据库配置 |
| spec 设计文件 | 5 | `docs/SPECIFICATION.md` | 文档审查 |
| 计划文档 | 同上 | `docs/PLAN.md` | 文档审查 |
| main/dev/feature Gitflow | 10 | Git 历史、`docs/GITFLOW.md` | 分支、提交、钩子与 CI |
| main 不直接修改/提交/推送 | 同上 | `scripts/hooks/` | 钩子测试与 PR |
| feature 基于 dev 后合并 dev | 同上 | Git 历史 | 每阶段分支合并记录 |
| 推送 dev 并提交 PR 到 main | 10 | 远程仓库 | PR 链接与合并记录 |
| 远程 main 保护 | 5 | Git 钩子、CI、远程设置 | GitHub 设置截图/规则；Free 私有仓库限制需用户决策 |
| Docker 部署 | 5 | Dockerfiles、Compose | 镜像构建与启动验证 |
| AI 生成前后端 Dockerfile | 5 | `backend/Dockerfile`、`frontend/Dockerfile` | 文件与构建记录 |
| Compose 编排三容器 | 5 | `docker-compose.yml` | `docker compose config`、容器状态 |
| 功能无报错无 bug | 5 | 全项目 | 自动化测试、构建、冒烟 |
| 登录注册 | 10 | 认证 API、Auth 页面 | 后端认证测试、浏览器冒烟 |
| Markdown 流式渲染 | 5 | SSE 解析、ReactMarkdown | 前端测试与聊天流测试 |
| 深度思考 | 10 | 模型请求、reasoning SSE、界面 | 搜索/聊天服务测试 |
| 联网搜索 | 10 | Context7 适配器、来源 UI | 搜索适配器测试、真实 Context7 冒烟 |
| 会话管理 | 5 | CRUD API、侧栏 | 后端会话测试、界面测试 |
| 模型切换 | 5 | 模型白名单、下拉框 | 模型映射测试、前端构建 |

