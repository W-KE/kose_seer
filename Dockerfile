# syntax=docker/dockerfile:1
FROM node:22-bookworm AS build

# 原版素材清单：从固定版本的 git 树生成，素材本身在首次用到时下载
ARG ASSET_COMMIT=29bf4ac9db970cec3e98cd1a64f233600c1ad162
COPY deploy/docker/resource-tree.cjs /tmp/resource-tree.cjs
RUN git init -q /tmp/reseer && cd /tmp/reseer \
 && git fetch -q --depth 1 --filter=blob:none https://github.com/hex3f/Reseer.git "$ASSET_COMMIT" \
 && node /tmp/resource-tree.cjs "$ASSET_COMMIT" /tmp/resource-tree.json \
 && echo "79bdc1147d99954cd025fac19de2c15a7f21aeae4c5dc4c5d758a1debc08c8f1  /tmp/resource-tree.json" | sha256sum -c -

# 先装依赖，改代码时不用重装
WORKDIR /seer
COPY deploy/baseline/app/package.json deploy/baseline/app/package-lock.json app/
COPY deploy/baseline/app/web/package.json deploy/baseline/app/web/package-lock.json app/web/
COPY deploy/baseline/client/package.json deploy/baseline/client/package-lock.json client/
RUN npm ci --prefix app --omit=dev --no-audit --no-fund \
 && npm ci --prefix app/web --no-audit --no-fund \
 && npm ci --prefix client --no-audit --no-fund

COPY deploy/baseline/ ./
RUN cd app/web && npx vite build && find . -mindepth 1 -maxdepth 1 ! -name dist -exec rm -rf {} + \
 && mv /tmp/resource-tree.json /seer/client/ \
 && mkdir -p /seer/app/data /seer/app/logs /seer/client/assets
COPY deploy/docker/start.cjs deploy/docker/invite deploy/docker/gm-admin ./

FROM node:22-bookworm-slim
ENV NODE_ENV=production TZ=Asia/Shanghai
COPY --from=build /seer /seer
RUN chmod +x /seer/invite /seer/gm-admin && ln -s /seer/invite /seer/gm-admin /usr/local/bin/
WORKDIR /seer
EXPOSE 18760 3002
VOLUME ["/seer/app/data", "/seer/client/assets"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:18760/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "/seer/start.cjs"]
