# Reproducible Letta App Server for the Tamam cell.
# node:22 satisfies letta-code engines ^22.23.4; pin the exact version proven live.
FROM node:22-slim
ENV DISABLE_AUTOUPDATER=1
# Pin the working version (0.34.98). npm global install gives the `letta` bin (dist/letta.js).
RUN npm install -g @letta-ai/letta-code@0.34.98 --no-audit --no-fund
WORKDIR /root
EXPOSE 8283
ENTRYPOINT ["letta"]
CMD ["server", "--listen", "ws://0.0.0.0:8283"]
