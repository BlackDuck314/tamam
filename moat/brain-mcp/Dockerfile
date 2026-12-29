# tamam-brain MCP — the brain kernel as a Streamable HTTP MCP server for Tamam bots.
# Self-contained: moat/brain-mcp holds src/server.ts + vendored kernel (src/brain/) + migrations/.

FROM node:24.24.0-bookworm-slim

WORKDIR /app

COPY moat/brain-mcp/package.json ./package.json
COPY moat/brain-mcp/src ./src
COPY moat/brain-mcp/migrations ./migrations

RUN npm install --no-audit --no-fund

ENV PORT=8899
EXPOSE 8899 8443

CMD ["node_modules/.bin/tsx", "src/server.ts"]
