FROM node:20-alpine

WORKDIR /app

# 复制依赖与核心服务端代码（若容器使用 JSON 存储，设置 USE_MYSQL=0）
COPY package.json ./
COPY db.js ./
COPY server.js ./
COPY public ./public

RUN mkdir -p /app/data

ENV PORT=3000
ENV HOST=0.0.0.0
EXPOSE 3000

CMD ["node", "server.js"]
