# tamam-brain — the knowledge engine container: runs the kernel migrations on boot,
# then serves recall / remember over HTTP. Own engine, own DB, no ai-staff coupling.
FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY packages/brain ./brain
COPY deploy/brain-entry.mjs ./entry.mjs
COPY deploy/brain-entry-package.json ./package.json
RUN npm install --no-audit --no-fund

ENV ADMIN_URL=""
EXPOSE 8080
CMD ["node", "entry.mjs"]
