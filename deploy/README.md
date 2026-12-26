# 部署基线

`deploy/baseline/` 是现网 `/opt/kose-seer/{app,client}` 的原样快照，是部署内容的唯一来源。

- 捕获：2026-11-18 18:19（`classic-polish-v5-20261118` 发布后），只读 tar。
- 范围：排除 `._*`、`app/src`（不参与运行，见下）、`app/node_modules`（按 `app/package-lock.json` 安装）、`app/data`（玩家存档）、`app/logs`、`client/assets`（2.5G 上游资源缓存）、`client/node_modules`、`client/resource-tree.json`。
- `MANIFEST.tsv`：`路径 sha256 权限 属主`。git 不保存 640/属主，安装时按此文件设置。
- 服务端源码在 `app/src`，`app/dist` 由 `npm run build` 生成，不要手改。`app/config` 直接修改。

## Docker 部署

把仓库根目录的 `compose.yaml` 复制到服务器（Dockge 直接粘贴），启动即可。镜像由 GitHub Actions 在 `main` 更新后自动构建，通过启动检查才会发布到 `ghcr.io/w-ke/kose_seer`，怀旧版的标签是 `ce` 和 `ce-提交号前 7 位`，`latest` 与 `ce` 始终是同一个镜像。`standard` 留给标准版，从它自己的分支发布。

- 存档在 `./data`，更新前先备份；素材缓存在 `./assets`，可以删，会重新下载。
- 第一次启动时，日志里会打印一个邀请码。以后用 `docker exec seer invite` 生成，7 天内有效，只能用一次。
- 管理后台在 18761 端口，用游戏账号登录。先运行 `docker exec seer gm-admin 邮箱` 设为管理员，加 `--remove` 撤销。不想要后台就设环境变量 `GM_ENABLED: "false"`。
- 访问 GitHub 慢时，用环境变量 `ASSET_BASE` 换素材镜像，例如 `https://镜像地址/hex3f/Reseer`，文件仍会校验。
- 有自己的素材池时，用环境变量 `ASSET_POOL` 指定到版本为止，例如 `http://素材池地址:18780/reseer/2026-01-20_1207`。素材只从池子取，不去 GitHub，文件仍会校验；填错版本时，内容不同的文件会报 `Asset checksum failed`。它比 `ASSET_BASE` 优先，本地运行也能用；本地第一次启动仍要从 GitHub 下载一次素材清单。
- 在后台改的游戏配置写在容器里，更新镜像后会还原；要长期保留就改仓库里的配置。
- 退回旧版：把 `ce` 换成 `ce-提交号`（最早的 `3ef9241`、`b4c2111` 没有前缀），并恢复更新前备份的 `data`。
- 自己构建：在仓库根目录运行 `docker build -t seer .`。

## 本地运行

需要 Node.js 20 以上。Windows 双击仓库根目录的 `start-local.bat`；其他系统运行 `node scripts/start-local.cjs`。

- 首次启动会安装依赖、下载素材清单（约 10 MB），然后启动游戏服务（9999）和网页服务（18760），并在 Windows 上打开 http://127.0.0.1:18760/ 。`--no-open` 不打开浏览器。
- 注册要邀请码。每次启动都会打印一个已填好邀请码的注册链接，24 小时内可用一次。
- 必须用 `127.0.0.1` 访问，`localhost` 会被网页服务拒绝。
- 原版素材在首次用到时从 GitHub 下载到 `client/assets/`，第一次进场景较慢。
- 存档是 `app/data/seer.db`，不进 git。备份前先停服。
- 在窗口里按一次 Ctrl+C 或输入 `exit`，存档后退出。窗口也是 GM 控制台，输入 `help` 查看命令。
- 网页服务日志在 `app/logs/web.log`。

## 节日活动

圣诞（12 月 25 日到 31 日）和跨年夜（12 月 31 日 20 点到 21 点）按服务器的北京时间每年自动开关，不用手动开启。日期、NPC 顺序和奖励都在 `app/config/data/json/festivals.json`，改完重启服务生效；哪些是官方记录、哪些是本项目自己定的，文件开头有说明。

冰系精灵争霸赛（12 月 31 日到次年 1 月 14 日，斯诺星）也在同一个文件里：每日冰牌上限、小游戏和勇士的冰牌数、三座奖杯的门槛、三族勇士的等级都可以改。日期和勇士等级另外写在客户端的 NPC 台词里，打过补丁的 `NieoCore.swf` 不会随配置自动改，两边不一致时 `scripts/test-ice-king.cjs` 会报错。

春节分三部分，配置在同一个文件的 `spring` 里：稀有精灵大拜年（2 月 5 日到 2 月 25 日，按官方时刻表整点换地图）、精灵邀请函（1 月 22 日起藏在各星球第一个场景，凭它在传送舱看时刻表）、船员红包（除夕前一天到正月十五）。正月初一的日期写在 `newYearDays` 表里，到 2050 年为止，不要改用 Node 自带的农历，它会把 2027 年和 2030 年算错一天。时刻表面板是官方原件，改了 `timetable` 面板不会跟着变，`scripts/test-spring-festival.cjs` 会报错。

重新生成 `NieoCore.swf` 时按这个顺序运行：`build-festival-client.cjs`、`build-ice-king-client.cjs`、`build-spring-festival-client.cjs`。

## 合并别人的客户端改动

`scripts/merge-client-tags.cjs` 按代码块合并 SWF：别人改过、我们没改的直接取用，两边都改过的会报错停下。2026-12-25 用它从 `celestial-wu/kose_seer_ce`（`b8bec538`）取来三处修复：战斗强化等级按出招顺序显示、NoNo 飞行时刷新信息不掉下来、精灵背包显示种族值。对应的 AS3 源码在 `compat/client-patches/` 的 `battle-stages`、`nono-flight`、`pet-base-stats`。

## 服务端源码

2026-11-18 曾删除 TS 源码、直接改 `dist`；2026-12-24 从 git 历史恢复。做法是把 `d2502b9`、`d97fe3a^` 和三个 `codex/*` 分支的源码分别编译，取编译结果与现有 `dist` 逻辑一致的版本。

- `src` 是 TS 与 JS 混合：724 个 `.ts`，193 个 `.js`。后者没有与 `dist` 一致的 TS，暂时原样保留，构建时直接复制。其中 104 个有较旧的 TS 可参考，89 个完全没有。
- 转换一个 `.js`：改名为 `.ts` 并补类型，删掉原 `.js`，再运行 `npm run build`，用 `git diff dist` 确认逻辑没变。
- `npm run build`（在 `app/` 下）：类型检查、编译、更新 `dist`。`npm run build:check` 只核对 `dist` 是否与 `src` 一致。
- 已知类型错误记在 `app/scripts/known-type-errors.json`，出现新错误时构建失败。修掉旧错误后运行 `node scripts/build-dist.js --accept-type-errors` 更新清单。
- `npm test` 有 21 个旧用例失败，预期值与现行规则不符，尚未逐个确认。

## 每版流程

1. 服务端改 `app/src` 后运行 `npm run build`；配置和客户端直接改目标文件（新增 dist 文件要 `git add -f`，因为 `app/.gitignore` 忽略 `dist/`）。
2. 同一提交里更新 `MANIFEST.tsv`：先 `git add` 改动，运行 `node scripts/update-manifest.cjs`，再 `git add deploy/baseline/MANIFEST.tsv`。新文件权限：`app/` 下 640，`client/` 下 644，属主均为 `root:kose-seer`。
3. 发布前在服务器跑 `deploy/verify-baseline.sh /opt/kose-seer <上一版 MANIFEST>`，确认现网等于上一版基线。
4. 发布后跑 `deploy/verify-baseline.sh /opt/kose-seer`，确认现网等于本版基线。

检查 git 能否重建：`git archive HEAD deploy/baseline | tar -x -C /tmp/x && deploy/verify-baseline.sh /tmp/x/deploy/baseline`。
