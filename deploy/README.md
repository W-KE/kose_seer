# 部署基线

`deploy/baseline/` 是现网 `/opt/kose-seer/{app,client}` 的原样快照，是部署内容的唯一来源。

- 捕获：2026-11-18 18:19（`classic-polish-v5-20261118` 发布后），只读 tar。
- 范围：排除 `._*`、`app/src`（不参与运行，见下）、`app/node_modules`（按 `app/package-lock.json` 安装）、`app/data`（玩家存档）、`app/logs`、`client/assets`（2.5G 上游资源缓存）、`client/node_modules`、`client/resource-tree.json`。
- `MANIFEST.tsv`：`路径 sha256 权限 属主`。git 不保存 640/属主，安装时按此文件设置。
- 服务端源码在 `app/src`，`app/dist` 由 `npm run build` 生成，不要手改。`app/config` 直接修改。

## 服务端源码

2026-11-18 曾删除 TS 源码、直接改 `dist`；2026-12-24 从 git 历史恢复。做法是把 `d2502b9`、`d97fe3a^` 和三个 `codex/*` 分支的源码分别编译，取编译结果与现有 `dist` 逻辑一致的版本。

- `src` 是 TS 与 JS 混合：724 个 `.ts`，193 个 `.js`。后者没有与 `dist` 一致的 TS，暂时原样保留，构建时直接复制。其中 104 个有较旧的 TS 可参考，89 个完全没有。
- 转换一个 `.js`：改名为 `.ts` 并补类型，删掉原 `.js`，再运行 `npm run build`，用 `git diff dist` 确认逻辑没变。
- `npm run build`（在 `app/` 下）：类型检查、编译、更新 `dist`。`npm run build:check` 只核对 `dist` 是否与 `src` 一致。
- 已知类型错误记在 `app/scripts/known-type-errors.json`，出现新错误时构建失败。修掉旧错误后运行 `node scripts/build-dist.js --accept-type-errors` 更新清单。
- `npm test` 有 21 个旧用例失败，预期值与现行规则不符，尚未逐个确认。

## 每版流程

1. 服务端改 `app/src` 后运行 `npm run build`；配置和客户端直接改目标文件（新增 dist 文件要 `git add -f`，因为 `app/.gitignore` 忽略 `dist/`）。
2. 同一提交里更新 `MANIFEST.tsv` 中对应行。新文件权限：`app/` 下 640，`client/` 下 644，属主均为 `root:kose-seer`。
3. 发布前在服务器跑 `deploy/verify-baseline.sh /opt/kose-seer <上一版 MANIFEST>`，确认现网等于上一版基线。
4. 发布后跑 `deploy/verify-baseline.sh /opt/kose-seer`，确认现网等于本版基线。

检查 git 能否重建：`git archive HEAD deploy/baseline | tar -x -C /tmp/x && deploy/verify-baseline.sh /tmp/x/deploy/baseline`。
