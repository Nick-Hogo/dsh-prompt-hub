# 向 DSH Prompt Hub 贡献规则

DSH Prompt Hub 通过 GitHub Pull Request 管理社区与官方提示词规则。合并到 `main` 分支后，GitHub Actions 会自动生成轻量级摘要索引与按需详情文件，并发布到 GitHub Pages 供所有插件端订阅与更新。

## 提交流程

1. Fork 本仓库并新建分支。
2. 在 `hub/rules/` 目录下创建 `<id>.md`（文件名必须与 `id` 一致，仅使用小写字母、数字和连字符 `-`）。
3. 按下方模板填写元数据与提示词正文：

```markdown
---
id: your-rule-slug
label: 规则显示名称
summary: 一句话摘要（控制在 80 字以内，用于在插件列表页展示，避免信息过载）
author: 你的 GitHub 用户名
tags: [分类标签1, 分类标签2]
---
这里填写完整的系统提示词正文……
```

4. 在本地运行校验命令，确认格式与字段合法：

```bash
npm run check:hub
```

5. 提交 Pull Request。CI 校验与人工审核通过合并后，规则会自动同步至线上 Hub。

## 审核原则

- **安全透明**：严禁包含任何形式的提示词注入（Prompt Injection）、隐蔽指令、外发敏感信息或破坏宿主安全边界的内容。
- **职责单一**：单条规则聚焦一个清晰的能力、规范或风格，便于用户按工作区自由组合。
- **摘要准确**：`summary` 需真实反映规则作用，插件端默认仅加载摘要，用户展开或收藏时才拉取全文。
