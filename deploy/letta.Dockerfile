# Reproducible Letta App Server for the Tamam cell.
# node:22 satisfies letta-code engines ^22.23.4; pin the exact version proven live.
FROM node:22-slim
ENV DISABLE_AUTOUPDATER=1
# Self-contained: use the LOCAL backend (own data dir), never Letta Cloud. The local backend is
# gated by this experimental flag (same as the engineer's host); DIR points at the mounted volume.
ENV LETTA_LOCAL_BACKEND_EXPERIMENTAL=1 \
    LETTA_LOCAL_BACKEND_DIR=/root/.letta/lc-local-backend
# letta-code pulls a native dep (node-pty) that node-gyp must compile; slim images lack the
# toolchain. Install the minimum build deps, then the pinned package, then build artifacts stay.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
RUN npm install -g @letta-ai/letta-code@0.34.98 --no-audit --no-fund
WORKDIR /root
# The App Server binds 0.0.0.0 in the cell, so it requires auth (correctly). Capability-token
# auth: the token file is mounted/created at run time; the tamam-api device presents the same token.
EXPOSE 8283
ENTRYPOINT ["letta"]
CMD ["server", "--listen", "ws://0.0.0.0:8283", "--ws-auth", "capability-token", "--ws-token-file", "/run/tamam/ws-token"]
