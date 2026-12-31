FROM node:24-slim AS frontend
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend .
RUN npm run build

FROM rust:1-slim-trixie AS backend
WORKDIR /app
COPY backend .
# The caches keep compiled dependencies between builds.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    cargo build --release --locked && cp target/release/website /website

FROM debian:trixie-slim
WORKDIR /app
ENV HOST=0.0.0.0 PORT=4321 PAGES_DIR=/app/pages
COPY --from=backend /website ./website
COPY --from=frontend /app/dist ./pages
USER nobody
EXPOSE 4321
CMD ["./website"]
