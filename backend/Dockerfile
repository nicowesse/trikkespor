# syntax=docker/dockerfile:1
FROM rust:1.99-slim-trixie AS build
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    cargo build --release --locked && cp target/release/api /api

FROM gcr.io/distroless/cc-debian13:nonroot
COPY --from=build /api /api
ENTRYPOINT ["/api"]
CMD ["serve"]