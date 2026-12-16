# tamam-api — the runtime device: owns the App Server WS + capability token, runs the cop, and
# exposes HTTP for the shell. Own dev device; holds no secrets in the image (all env-injected).
FROM node:22-slim
WORKDIR /app
COPY services/tam-runtime/src/appserver.ts ./appserver.ts
COPY services/tam-runtime/src/appserver-client-types.ts ./appserver-client-types.ts
COPY packages/cop/src/*.ts ./cop/
COPY deploy/api-entry.mjs ./entry.mjs
COPY deploy/api-package.json ./package.json
RUN npm install --no-audit --no-fund
ENV TAMAM_LEtta_URL="ws://tamam-letta:8283/ws"
EXPOSE 8284
CMD ["node", "--experimental-strip-types", "entry.mjs"]
