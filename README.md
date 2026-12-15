# 提示词工坊（DSH Prompt Hub）

DeepSeek Harness 插件：按全局与工作区管理自定义系统提示词规则，并可从社区提示词 Hub 浏览、收藏和订阅规则。

![icon](icon.svg)

## 功能

- 全局或按工作区启用系统提示词规则，规则可按需开启、停用和调整适用工作区。
- 侧栏「提示词工坊」统一管理自建规则与收藏规则，支持来源筛选、实时预览和规则导入导出。
- 订阅社区 Hub：默认只加载摘要索引，展开或收藏时才拉取正文，减少上下文占用。
- 远端不可用时自动回退到插件内置的 Hub 静态数据。
- 规则修改后立即作用于后续模型步骤，无需重启 DSH。

## 安装

```bash
dsh plugin --profile <你的 profile> add @nick-hogo/dsh-prompt-hub
```

安装后重启 DSH，侧栏会出现「提示词工坊」。

插件在 DSH 0.2.2-rc.1 上验证。仅发布后 24 小时内需要指定版本号（例如 `@nick-hogo/dsh-prompt-hub@1.3.0`），因为 pnpm 会跳过发布未满 24 小时的新版本。

## 使用

1. 在侧栏打开「提示词工坊」。
2. 在规则库中新建规则，填写名称、正文，并选择生效范围（全局或指定工作区）。
3. 在 Hub 标签中浏览社区规则，收藏或启用需要的规则。
4. 对话时，命中的规则会自动注入系统提示词；工作区切换后按当前工作区重新匹配。

## 配置

可在 profile 的 `cordis.patch.yml` 中覆盖配置：

```yaml
- id: dsh-prompt-hub
  config:
    dataDir: /path/to/prompt-hub-data
    hubUrl: https://nick-hogo.github.io/dsh-prompt-hub
```

| 配置项 | 说明 | 默认值 |
| --- | --- | --- |
| `dataDir` | 本地规则与 Hub 缓存目录 | `~/.dsh/dsh-prompt-hub` |
| `hubUrl` | 社区 Hub 远端地址 | `https://nick-hogo.github.io/dsh-prompt-hub` |
| `bundledHubDir` | 内置离线 Hub 数据目录 | 包内的 `hub/dist` |

## 社区 Hub

- Hub 站点：<https://nick-hogo.github.io/dsh-prompt-hub>
- 规则贡献指南：[hub/CONTRIBUTING.md](hub/CONTRIBUTING.md)
- 源仓库：<https://github.com/Nick-Hogo/dsh-prompt-hub>

规则源文件位于 `hub/rules/*.md`，合并到 `main` 后由 GitHub Actions 构建并发布到 GitHub Pages。

## 开发

```bash
npm test          # 运行插件与前端测试
npm run build:hub # 由 hub/rules/*.md 生成 hub/dist
npm run check:hub # 校验 Hub 规则格式
```

## 许可证

MIT
