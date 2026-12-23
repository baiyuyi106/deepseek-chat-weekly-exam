# Gitflow 规范

## 分支模型

- `main`：交付基线，只允许通过已检查的 PR 合并，不允许删除。
- `dev`：集成分支，接收经过测试的功能分支。
- `feature/<序号>-<主题>`：每个独立任务从最新 `dev` 创建。

## 工作流

```text
dev
 └─ feature/task
      ├─ 开发与测试提交
      └─ 合并回 dev
dev
 └─ pull request → main
```

每个任务执行：

```powershell
git switch dev
git pull --ff-only origin dev
git switch -c feature/<task>
# 开发、测试、提交
git switch dev
git merge --no-ff feature/<task>
git push origin dev
```

最终从 `dev` 创建 PR 到 `main`，检查通过后合并。

## 禁止事项

- 不在 `main` 上直接提交或推送。
- 不从旧功能分支继续派生无关任务。
- 不使用强推覆盖 `main` 或 `dev`。
- 不删除远程 `main`。
- 不提交 `.env`、API Key、Token、数据库数据或测试用户真实凭据。

## 初始化例外

本地仓库初始化时，仅为保存原始试题 DOCX 创建一次 `main` 根提交。此提交是导入既有输入，不属于功能开发。此后 `main` 不再接受直接写入。

## 本地强制措施

`scripts/hooks/pre-commit` 阻止在 `main` 上提交；`scripts/hooks/pre-push` 阻止直接推送 `main`。安装方式：

```powershell
pwsh ./scripts/install-git-hooks.ps1
```

CI 对 `dev` 和 PR 执行前后端测试与构建。

## 远程保护说明

GitHub Free 的私有仓库不支持分支规则集。仓库保持私有时，必须依赖本地钩子、CI 和评审约定；若仓库改为公开或升级到支持规则集的计划，应启用：禁止删除、禁止强推、必须 PR、必须通过 CI。

