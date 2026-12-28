# tamam-brain MCP — the brain kernel as a Streamable HTTP MCP server for Tamam bots.

FROM node:24.24.0-bookworm-slim

WORKDIR /app

# Manifests first for a stable dependency layer.
COPY moat/brain-mcp/package.json ./package.json
COPY moat/brain/package.json ./brain/package.json
# The brain kernel source (types + Postgres store + migrations).
COPY moat/brain ./brain
COPY moat/brain-mcp/src ./src

RUN npm install --no-audit --no-fund

ENV PORT=8899
EXPOSE 8899

CMD ["node_modules/.bin/tsx", "src/server.ts"]
