FROM node:20-alpine

WORKDIR /app

# 纯 Node.js 内置模块运行，无需额外 npm 依赖
COPY package.json ./
COPY server.js ./
COPY public ./public

RUN mkdir -p /app/data

ENV PORT=3000
ENV HOST=0.0.0.0
EXPOSE 3000

CMD ["node", "server.js"]
