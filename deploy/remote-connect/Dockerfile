FROM rust:1.99-bookworm AS build
RUN cargo install --locked --version '=1.7.0' --features server iroh-relay

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/cargo/bin/iroh-relay /usr/local/bin/iroh-relay
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/iroh-relay", "--config-path", "/etc/iroh/relay.toml"]
