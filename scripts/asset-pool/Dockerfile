# 素材池服务。镜像里只有工具，没有任何素材；池子在运行时挂载到 /pool。
FROM node:22-alpine
ENV NODE_ENV=production TZ=Asia/Shanghai HOST=0.0.0.0 PORT=18780 SEER_POOL=/pool
WORKDIR /app
COPY pool.cjs serve.cjs official.cjs watch.cjs ./
# docker exec 容器名 pool verify
RUN printf '#!/bin/sh\nexec node /app/pool.cjs "$@"\n' > /usr/local/bin/pool && chmod +x /usr/local/bin/pool
USER node
EXPOSE 18780
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["wget", "-qO", "/dev/null", "http://127.0.0.1:18780/lists/"]
CMD ["node", "serve.cjs"]
