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

怀旧版填上 `ASSET_POOL=http://服务器地址:18780/reseer/2026-01-20_1207` 就从这里取素材。
