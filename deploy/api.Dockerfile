# tamam-api — the runtime device: owns the App Server WS + capability token, runs the cop, and
# exposes HTTP for the shell. Own dev device; holds no secrets in the image (all env/file-injected).
FROM node:22-slim
WORKDIR /app

# letta-code's node-pty needs node-gyp to compile → same toolchain as the letta image.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# appserver (the AppServerTam seam) + its type
COPY services/tam-runtime/src/appserver.ts ./appserver.ts
COPY services/tam-runtime/src/appserver-client-types.ts ./appserver-client-types.ts

# cop (dlp / judge / broker / typesafe) as local modules
COPY packages/cop/src/dlp.ts ./cop/dlp.ts
COPY packages/cop/src/judge.ts ./cop/judge.ts
COPY packages/cop/src/broker.ts ./cop/broker.ts
COPY packages/cop/src/typesafe.ts ./cop/typesafe.ts
# Node strip-types wants `.ts` import specifiers, but the repo uses the standard `.js` bundler
# convention. Rewrite `.js` → `.ts` in the copied modules + the appserver seam ONLY in the image.
RUN sed -i 's/\.\/\([a-z-]*\)\.js/.\/\1.ts/g' ./cop/*.ts ./appserver.ts ./appserver-client-types.ts 2>/dev/null || true

COPY deploy/api-entry.mjs ./entry.mjs
COPY deploy/api-package.json ./package.json
RUN npm install --no-audit --no-fund

# node:22 can strip types when running .mjs that imports .ts; give it the flag.
ENV NODE_OPTIONS="--experimental-strip-types"
ENV TAMAM_LEtta_URL="ws://tamam-letta:8283/ws"
EXPOSE 8284
CMD ["node", "entry.mjs"]
