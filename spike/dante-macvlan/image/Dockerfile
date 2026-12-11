# Spike only: Inferno (Dante) + Statime (PTPv1) in one zone container.
# Not a product image. See ../README.md.

# Pinned commits: the spike must be repeatable.
ARG INFERNO_REF=9767558e0905c9e9c960f5a60e050fbdc38300b7
ARG STATIME_REF=244f20a56c173b1881f2e5e83652bb8b8209b2ab

FROM rust:1.92.0-slim-trixie AS inferno-build
ARG INFERNO_REF
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git build-essential libasound2-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/teodly/inferno /src \
    && cd /src \
    && git checkout "$INFERNO_REF" \
    && git submodule update --init --recursive
WORKDIR /src
RUN cargo build --release -p alsa_pcm_inferno

FROM rust:1.92.0-slim-trixie AS statime-build
ARG STATIME_REF
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git build-essential pkg-config \
    && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/teodly/statime /src \
    && cd /src \
    && git checkout "$STATIME_REF" \
    && git submodule update --init --recursive
WORKDIR /src
RUN cargo build --release -p statime-linux --bin statime

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    libasound2t64 alsa-utils ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=inferno-build /src/target/release/libasound_module_pcm_inferno.so /tmp/
COPY --from=statime-build /src/target/release/statime /usr/local/bin/statime
# Debian keeps ALSA plugins in the multiarch dir. libasound2t64 does
# not create it, so make it first.
RUN dir="/usr/lib/$(uname -m)-linux-gnu/alsa-lib" \
    && mkdir -p "$dir" \
    && mv /tmp/libasound_module_pcm_inferno.so "$dir/"

COPY asound.conf /etc/asound.conf
COPY statime.toml /etc/statime/statime.toml
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

ENV TZ=Etc/UTC
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
