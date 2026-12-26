# syntax=docker/dockerfile:1
# 标准版服务端。镜像里没有官方客户端（约 38 GB），运行时把归档目录只读挂载到 /archive。
FROM node:22-bookworm-slim AS deps
WORKDIR /seer
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS admin
WORKDIR /admin
COPY admin/package.json admin/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY admin ./
RUN npm run build

FROM node:22-bookworm-slim
# 开源中文字体文泉驿微米黑（Apache 2.0 / GPL 3），界面里的通用字体用它。要选数字、英文、中文都有的：Droid Sans Fallback 没有数字，界面上的数值会全部空着
RUN apt-get update && apt-get install -y --no-install-recommends fonts-wqy-microhei && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production TZ=Asia/Shanghai HOST=0.0.0.0 PORT=18770 \
    SEER_STANDARD_DIR=/archive SEER_STANDARD_SAVE=/data \
    SEER_STANDARD_FONT=/usr/share/fonts/truetype/wqy/wqy-microhei.ttc
WORKDIR /seer
COPY --from=deps /seer/node_modules node_modules
COPY package.json ./
COPY src src
COPY tools tools
COPY data data
COPY --from=admin /admin/dist admin/dist
# docker exec 容器名 invite / gm-admin 邮箱 / check-archive
RUN chmod +x tools/invite.cjs tools/gm-admin.cjs tools/check-archive.cjs && ln -s /seer/tools/check-archive.cjs /usr/local/bin/check-archive && ln -s /seer/tools/invite.cjs /usr/local/bin/invite && ln -s /seer/tools/gm-admin.cjs /usr/local/bin/gm-admin
EXPOSE 18770
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:18770/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/main.cjs"]
