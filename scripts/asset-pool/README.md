# 素材池

同样的内容只存一份，每个版本是一份文件列表，按“版本 + 路径”取素材。命令和目录结构写在 `pool.cjs`、`serve.cjs` 开头。素材版权归淘米，池子不进仓库，也不要放到公网。

## 放到服务器

镜像 `ghcr.io/w-ke/kose_seer:pool` 只有工具，没有素材。把 `compose.yaml` 复制到服务器，`./pool` 换成池子的实际路径，然后 `docker compose up -d`。

第一次把池子放上去：

1. 先复制 `lists` 文件夹，它很小。
2. 服务器上已经有标准版归档或怀旧版素材缓存的，直接从那里补，不用再传。`/素材目录` 是同时装着池子和旧归档的那一层：

   ```sh
   docker run --rm --user 0 -v /素材目录:/a -e SEER_POOL=/a/pool ghcr.io/w-ke/kose_seer:pool pool fill standard/2026-12-17_2159 /a/standard --link
   docker run --rm --user 0 -v /素材目录:/a -e SEER_POOL=/a/pool ghcr.io/w-ke/kose_seer:pool pool fill reseer/2026-01-20_1207 /a/ce --link
   ```

   `--link` 不多占空间，但旧归档和池子从此是同一份数据，都不要改。提示不能链接时去掉它，会复制一份。
3. 还缺的从电脑复制 `objects`，已经有的会跳过。Windows 上可以用 `robocopy 本机池子 服务器上的池子 /E /MT:8 /R:2 /W:5`。
4. `docker exec seer-pool pool verify --full` 核对全部内容。

## 官方更新

`compose.yaml` 里的 `seer-pool-watch` 每 6 小时看一次官方标准版的版本号。有更新就只下载变化的文件，存成一个新版本，旧版本不动；同时写一份对比报告：新增、修改、删除的文件，新下架的面板，被换掉的场景图标，新出现的“请前往微端”之类的提示。

报告在 `http://服务器地址:18780/reports/`。手动查一次：`docker exec seer-pool-watch node watch.cjs`。

- 没下载全就不会写新版本，下次自动重来。
- 官方清单没有文件名，新增的文件靠猜；猜不到的会在报告里写明数量，位置记在新版本的 `_archive/unnamed.json`。
- 要运行中的标准版换到新版本，是另一回事：先重建出目录，确认补丁和测试都没问题，再更新 `data/archive.json`。

## 接上怀旧版

怀旧版填上 `ASSET_POOL=http://服务器地址:18780/reseer/2026-01-20_1207` 就从这里取素材。
