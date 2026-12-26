FROM oven/bun:1.5.0-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM base AS builder
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID

ENV NEXT_PUBLIC_FIREBASE_API_KEY=${NEXT_PUBLIC_FIREBASE_API_KEY} \
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=${NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN} \
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=${NEXT_PUBLIC_FIREBASE_PROJECT_ID} \
    NEXT_PUBLIC_FIREBASE_APP_ID=${NEXT_PUBLIC_FIREBASE_APP_ID}

RUN if [ -z "$NEXT_PUBLIC_FIREBASE_API_KEY" ] \
    || [ -z "$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN" ] \
    || [ -z "$NEXT_PUBLIC_FIREBASE_PROJECT_ID" ] \
    || [ -z "$NEXT_PUBLIC_FIREBASE_APP_ID" ]; then \
    echo "Missing Firebase build args. Set _NEXT_PUBLIC_FIREBASE_API_KEY, _NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, _NEXT_PUBLIC_FIREBASE_PROJECT_ID, and _NEXT_PUBLIC_FIREBASE_APP_ID in the Cloud Build trigger." >&2; \
    exit 1; \
    fi && bun run lint && bun run build

RUN mkdir -p .next/standalone/.next \
    && cp -a public .next/standalone/public \
    && cp -a .next/static .next/standalone/.next/static

FROM oven/bun:1.5.0-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=8080

COPY --from=builder --chown=bun:bun /app/.next/standalone ./

USER bun
EXPOSE 8080
CMD ["bun", "server.js"]
