# Ultra-lightweight Node 22 Alpine image tuned for <1 vCPU / 1GB RAM overseas micro-instances (1Panel + Unix Socket ready)
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production \
    NODE_OPTIONS="--max-old-space-size=128" \
    CAMPUS_HOST=127.0.0.1 \
    CAMPUS_PORT=18785 \
    CAMPUS_FOOTBALL=1

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY src ./src
RUN mkdir -p /app/local /run/campus

# Healthcheck works seamlessly for both Unix Domain Socket (CAMPUS_SOCKET) and TCP (CAMPUS_PORT)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "const http=require('http'),s=process.env.CAMPUS_SOCKET;const req=http.get(s?{socketPath:s,path:'/healthz'}:{host:'127.0.0.1',port:process.env.CAMPUS_PORT||18785,path:'/healthz'},r=>process.exit(r.statusCode===200?0:1));req.on('error',()=>process.exit(1));"

CMD ["node", "src/index.mjs"]
