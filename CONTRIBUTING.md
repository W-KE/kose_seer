# 协作指南

仓库里有两个互相独立的版本。先看清你要改的是哪一个：

| | 怀旧版 | 标准版 |
|---|---|---|
| 是什么 | 2010 年初的怀旧服客户端 | 官方最后的 Flash 标准版客户端 |
| 主分支 | `main` | `epic/standard` |
| 服务端代码 | `deploy/baseline/app/src` | `standard/src` |
| 本机端口 | 18760 | 18770 |
| 详细说明 | [deploy/README.md](deploy/README.md) | [standard/README.md](https://github.com/W-KE/kose_seer/blob/epic/standard/standard/README.md) |
| 发布的镜像标签 | `ce`、`latest` | `standard` |

**推送或合并到这两个主分支，会自动发布新镜像**，别人更新后就会用上。所以不要直接推主分支，一律走 PR。

根目录的 README 和 HANDOFF 是前任维护者的记录，可以查资料，但里面的服务器地址、“推送目标”和“已授权直接推送部署”等说法都已失效，以本文为准。

## 第一次准备

需要 Git（带 Git LFS，Windows 版 Git 自带）和 Node.js 20 以上，建议用 22。仓库约 150 MB。

```powershell
git clone https://github.com/W-KE/kose_seer.git
cd kose_seer
gh repo set-default W-KE/kose_seer
```

最后一行需要 [GitHub CLI](https://cli.github.com/)。这个仓库是 fork 来的，不设的话，`gh pr create` 可能把 PR 开到上游仓库；在网页上开 PR 也要看清目标是 `W-KE/kose_seer`。

检出时如果提示 “files that should have been pointers”，可以忽略，只要 `git status` 是干净的就没问题。

两个版本都做的话，给标准版单独开一个工作目录，不用来回切分支：

```powershell
git worktree add ../kose_seer-standard epic/standard
```

## 怀旧版

**运行**：双击 `start-local.bat`，或运行 `node scripts/start-local.cjs`。它会安装依赖、下载素材清单、启动服务，并打印一个带邀请码的注册链接。必须用 `127.0.0.1` 打开，`localhost` 会被拒绝。存档在 `deploy/baseline/app/data/`，不进 git。

**修改**：

- 服务端改 `deploy/baseline/app/src`，再运行 `npm run build` 生成 `dist`。不要手改 `dist`，但要把它一起提交，新增的 `dist` 文件用 `git add -f`。
- 游戏数据改 `deploy/baseline/app/config`，改完重启。
- 客户端补丁的源码在 `compat/client-patches/`，构建脚本在 `scripts/build-*.cjs`。
- 改数据库结构时新增一个迁移脚本，编号接着最大的往下排，不要改已有的脚本。
- `deploy/baseline/` 有改动时，先 `git add` 改动，再更新文件清单：

```powershell
node scripts/update-manifest.cjs
git add deploy/baseline/MANIFEST.tsv
```

**测试**：前两条在 `deploy/baseline/app` 下运行，第三条在仓库根目录运行。

```powershell
npm run build:check
npm test
node scripts/test-breeding.cjs deploy/baseline/app
```

- `build:check` 必须通过。
- `npm test` 目前有 21 个旧用例失败（共 132 个），不要让失败变多。
- `scripts/test-*.cjs` 是各个玩法的回归测试，跑和你的改动有关的，用法写在每个文件开头。其中有些旧脚本本来就过不了，拿不准时在主分支上再跑一次作对比。

## 标准版

**先拿到客户端归档**：服务端要读官方客户端的文件（约 38 GB）。它不在仓库里，也不能放进来，请找 @W-KE 私下要。拿到后放在仓库旁边：

```text
上级目录/
├─ kose_seer/            怀旧版
├─ kose_seer-standard/   标准版
└─ seer-standard/        归档，里面是 client、data、_archive，只读，不要改
```

放在别处的话，用环境变量 `SEER_STANDARD_DIR` 指定位置。

**运行**：在 `standard` 目录下。

```powershell
npm install
npm run data
npm run admin
npm start
```

- `npm run data` 从归档导出数据表。启动时发现归档或导出脚本变了会自动重新导出；只跑测试时要自己先运行一次。
- 启动时会核对归档版本，缺文件、内容不对或客户端补丁打不上，都会列出文件并停下。核对整个归档用 `node tools/check-archive.cjs`。
- `npm run admin` 构建管理后台，不用后台可以跳过。
- 启动后打开 http://127.0.0.1:18770/ 。第一次启动会在窗口里打印邀请码，第一个注册的账号是管理员。

**修改**：代码在 `src/`，手工整理的数据在 `data/`。`generated/` 是导出的，不要手改，也不进 git。改完要重启服务才生效。

**测试**：运行 `npm test`，应当全部通过。没有归档时只有这几个能跑：

```powershell
node --test test/cipher.test.cjs test/files.test.cjs test/font.test.cjs test/loader-fix.test.cjs test/map-fix.test.cjs test/order-fix.test.cjs test/archive-check.test.cjs
```

标准版的 PR 目前没有自动检查，请在 PR 里写明本机测试的结果。

## 做一件事的流程

1. **认领**：在 [project](https://github.com/users/W-KE/projects/5) 里挑一条，指派给自己，状态改成 In Progress。没有合适的就新建一条。
2. **开分支**：从对应主分支的最新代码开始。分支名用 `类型/内容`，例如 `feat/weekend-exp`、`fix/standard-shop-price`。

   ```powershell
   git fetch origin
   git switch -c feat/weekend-exp origin/main
   ```

   标准版把 `origin/main` 换成 `origin/epic/standard`。
3. **改代码、写测试**，再进游戏实际点一遍。很多卡死只有在客户端里才看得到，光跑测试发现不了。
4. **提交**：格式是 `类型(范围): 英文说明`，标准版的范围写 `standard`。类型用 `feat`、`fix`、`docs`、`ci`、`refactor`、`test`。

   ```text
   feat(gameplay): add weekend double experience
   fix(standard): correct shop prices
   ```
5. **开 PR**：怀旧版合到 `main`，标准版合到 `epic/standard`，**注意选对目标分支**。写清改了什么、怎么测的、哪些没测、哪些规则是自定的，并附上 project 里那一条的标题。
6. **合并**：另一个人看过、测试通过后，由 @W-KE 合并，因为合并就等于发布。合并后把状态改成 Done。

**避免撞车**：`NieoCore.swf` 是二进制文件，git 合并不了。改它或 `overlay` 里别的 SWF 之前，先在 project 里认领并说一声，同一时间只让一个人改。真撞上了，以主分支的文件为底，重跑自己的补丁脚本，不要直接用自己那份盖过去；有些老脚本已经不能重跑，那就先商量。数据库迁移的编号也一样，先打招呼。

## 素材怎么管

官方素材不进仓库，仓库里只有补丁、脚本、哈希，以及怀旧版的 `overlay`。

**同一个路径可能有几个版本。** 例如 `resource/map/32.swf`，下面四个来源各不相同。所以说到一个素材，要写清“来源 + 路径”，不同来源的文件不要混放在一个目录里。

| 来源 | 是什么 |
|---|---|
| `standard` | 官方标准版归档 |
| `classic` | 官方怀旧服归档，2010 年初的内容 |
| `reseer` | [hex3f/Reseer](https://github.com/hex3f/Reseer)，怀旧版默认从这里下载素材 |
| `overlay` | 我们放进怀旧版的文件，优先于 `reseer` |

**版本号**一律写成官方发布的“日期_时间”（北京时间），例如 `2026-12-17_2159`，不用 r1、r2 或下载日期。同一个官方版本后来又补到文件，版本号不变，列表另存一份，后面加 `_补日期_时间`。

**改素材**：

- 官方归档和素材池只读，不要直接改里面的文件。
- 标准版在发送时现改，写在 `standard/src/*-fix.cjs`，并加进 `src/patches.cjs`。改之前先核对原文，和预期不同就报错。
- 怀旧版改 `overlay`，尽量写成能重复运行的脚本，和改好的文件一起提交。
- 往 `overlay` 放新文件，或从别的来源借文件时，在 `scripts/asset-catalog/notes.json` 的 `origins` 里登记改自哪里：

  ```json
  "resource/map/32.swf": { "from": "reseer", "note": "改了什么" }
  ```

- 标准版的代码新用到归档里的文件时，运行 `node tools/lock-archive.cjs 当前版本号 文件路径` 记进 `data/archive.json`。导出数据和补丁漏记的，测试会失败。

**入口没了，不等于素材没了。** 官方下架内容时，常常只是把入口换成“请前往微端”的弹窗，或把面板写进下架名单，文件还在。恢复之前先查版本目录：它能按文件名、面板名、精灵名搜索，列出各来源的版本、我们的修改历史和入口状态。发现新的改弹窗入口，登记到 `notes.json` 的 `entries`。版本目录由 `scripts/asset-catalog/build.cjs` 生成，要有全部归档才能运行，没有的话找 @W-KE 要生成好的网页。

**素材池**把所有来源放在一起，同样的内容只存一份，按“版本 + 路径”取，用法见 [scripts/asset-pool/README.md](scripts/asset-pool/README.md)。能连上素材池的话，怀旧版启动前设环境变量，就不用从 GitHub 下载素材，地址找 @W-KE 要：

```powershell
$env:ASSET_POOL = "http://素材池地址:18780/reseer/2026-01-20_1207"
node scripts/start-local.cjs
```

素材版权归淘米，只供自己研究和存档。归档、素材池和版本目录都不要公开，也不要放到公网。

## 规则怎么定

目标是还原当年的游戏，不是另做一套。

- 数值、流程、奖励尽量照官方原版。先查客户端和数据表，再查当年的攻略和录像。
- 查不到的，标准版先看怀旧版是怎么做的。
- 还是没有的，先商量再定，并在说明里标明「自定」。
- 查到的资料把来源写进数据文件或说明，方便以后核对。
- 怀旧版已经有的功能，标准版优先照搬，不要另做一个简化版。

## 不要提交的东西

仓库是公开的，推上去就很难彻底删掉。

- 官方客户端归档、素材池，或其中整批的素材
- 存档、数据库和日志
- 密码、令牌、邀请码、邮箱、自己服务器和素材池的地址
- 真实玩家的数据；测试请用临时账号
