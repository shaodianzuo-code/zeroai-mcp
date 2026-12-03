FROM node:22-alpine

LABEL io.modelcontextprotocol.server.name="io.github.shaodianzuo-code/zeroai-mcp"
LABEL org.opencontainers.image.source="https://github.com/shaodianzuo-code/zeroai-mcp"
LABEL org.opencontainers.image.description="Read-only ZeroAi membership and CDK catalog MCP server (stdio)."
LABEL org.opencontainers.image.licenses="MIT"

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY dist ./dist

ENTRYPOINT ["node", "dist/index.js"]
