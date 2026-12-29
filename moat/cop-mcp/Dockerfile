# tamam-cop MCP — the cop (DLP → Jev judge → broker) as a Streamable HTTP MCP server.

FROM node:24.24.0-bookworm-slim

WORKDIR /app

COPY moat/cop-mcp/package.json ./package.json
COPY moat/cop-mcp/src ./src

RUN npm install --no-audit --no-fund

ENV PORT=8897
EXPOSE 8897

CMD ["node_modules/.bin/tsx", "src/server.ts"]
