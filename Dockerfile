# Production Dockerfile for ERP System REST API
FROM node:22-alpine AS base

WORKDIR /app

# Copy dependency manifests first so the dependency layer is cached.
COPY --chown=node:node package*.json ./

# Install production dependencies only (dev dependencies are not needed at runtime).
RUN npm ci --omit=dev

# Copy application source code, schema/migrations and seeds.
COPY --chown=node:node src ./src
COPY --chown=node:node database ./database

# Upload directory must exist and be writable by the unprivileged runtime user.
RUN mkdir -p uploads/profile-images && chown -R node:node /app/uploads

ENV NODE_ENV=production \
    UPLOAD_DIR=uploads/profile-images

# Run as the built-in unprivileged user.
USER node

EXPOSE 4000

# Express answers HEAD for GET routes, so wget's spider request is sufficient.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4000/health || exit 1

CMD ["node", "src/server.js"]
