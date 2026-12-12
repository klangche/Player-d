# Player-d zone: .NET 8 API, the zone WebGUI, and one Dante device.
# One image for every zone; the stack YAML gives each its settings.
# Build context: repository root.

FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Framework-dependent output runs on every architecture of the
# runtime image, so it is built once on the build platform.
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:8.0 AS zone
WORKDIR /src
COPY zone/src/PlayerD.Zone/PlayerD.Zone.csproj zone/src/PlayerD.Zone/packages.lock.json ./
RUN dotnet restore --locked-mode
COPY zone/src/PlayerD.Zone/ ./
RUN dotnet publish -c Release --no-restore -p:UseAppHost=false -o /out

# Inferno: the open Dante stack, as an ALSA device. Pinned commits keep
# the build repeatable. Built for the target architecture.
FROM rust:1.92.0-bookworm AS inferno
ARG INFERNO_REF=9767558e0905c9e9c960f5a60e050fbdc38300b7
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git build-essential libasound2-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/teodly/inferno /src \
    && cd /src \
    && git checkout "$INFERNO_REF" \
    && git submodule update --init --recursive
WORKDIR /src
RUN cargo build --release -p alsa_pcm_inferno

# librespot: Spotify Connect receiver, outputs raw PCM to a FIFO.
FROM rust:1.92.0-bookworm AS librespot
ARG LIBRESPOT_REF=v0.8.0
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git build-essential pkg-config libasound2-dev \
    && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/librespot-org/librespot /src \
    && cd /src \
    && git checkout "$LIBRESPOT_REF"
WORKDIR /src
RUN cargo build --release -p librespot

# shairport-sync: AirPlay 2 receiver, outputs raw PCM to a pipe.
# nqptp: timing helper required by AirPlay 2. Built in the same stage
# to share the Debian build toolchain.
FROM debian:bookworm AS shairport
ARG SHAIRPORT_REF=4.3.5
ARG NQPTP_REF=1.2.9
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git build-essential autoconf automake libtool pkg-config xxd \
    libasound2-dev libavahi-client-dev libssl-dev libsoxr-dev libpopt-dev \
    libconfig-dev libplist-dev libsodium-dev libgcrypt-dev uuid-dev \
    libavutil-dev libavcodec-dev libavformat-dev libswresample-dev \
    && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/mikebrady/shairport-sync /src/shairport-sync \
    && cd /src/shairport-sync \
    && git checkout "$SHAIRPORT_REF"
WORKDIR /src/shairport-sync
RUN autoreconf -fi \
    && ./configure --with-airplay-2 --with-pipe --with-stdout --with-avahi \
        --with-ssl=openssl --with-soxr --sysconfdir=/etc \
    && make -j$(nproc) \
    && make install
RUN git clone https://github.com/mikebrady/nqptp /src/nqptp \
    && cd /src/nqptp \
    && git checkout "$NQPTP_REF"
WORKDIR /src/nqptp
RUN autoreconf -fi \
    && ./configure \
    && make -j$(nproc) \
    && make install

# Statime: one PTPv1 slave per zone, clocked by the Dante network.
FROM rust:1.92.0-bookworm AS statime
ARG STATIME_REF=244f20a56c173b1881f2e5e83652bb8b8209b2ab
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git build-essential pkg-config \
    && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/teodly/statime /src \
    && cd /src \
    && git checkout "$STATIME_REF" \
    && git submodule update --init --recursive
WORKDIR /src
RUN cargo build --release -p statime-linux --bin statime

FROM mcr.microsoft.com/dotnet/aspnet:8.0
ARG VERSION=dev
ENV PLAYERD_VERSION=$VERSION \
    ASPNETCORE_HTTP_PORTS= \
    PLAYERD_ZONE_NAME=Zone \
    PLAYERD_DANTE_NAME=pd-zone \
    PLAYERD_CHANNELS=2 \
    PLAYERD_INPUTS=2 \
    PLAYERD_SPEAKERS=Main
RUN apt-get update && apt-get install -y --no-install-recommends \
    libasound2 ca-certificates curl libavahi-client3 libssl3 libsoxr0 \
    libpopt0 libconfig9 avahi-daemon \
    libplist3 libsodium23 libgcrypt20 libuuid1 \
    libavutil57 libavcodec59 libavformat59 libswresample4 \
    && rm -rf /var/lib/apt/lists/*

COPY zone/alsa-inferno.conf /etc/asound.conf
COPY zone/statime.toml /etc/statime/statime.toml
COPY zone/entrypoint.sh /usr/local/bin/entrypoint.sh
COPY --from=inferno /src/target/release/libasound_module_pcm_inferno.so /tmp/
COPY --from=statime /src/target/release/statime /usr/local/bin/statime
COPY --from=librespot /src/target/release/librespot /usr/local/bin/librespot
COPY --from=shairport /usr/local/bin/shairport-sync /usr/local/bin/shairport-sync
COPY --from=shairport /usr/local/bin/nqptp /usr/local/bin/nqptp
COPY zone/spotify-event.sh /usr/local/bin/spotify-event.sh
# Debian keeps ALSA plugins in the multiarch dir. libasound2 does not
# create it, so make it first.
RUN dir="/usr/lib/$(uname -m)-linux-gnu/alsa-lib" \
    && mkdir -p "$dir" \
    && mv /tmp/libasound_module_pcm_inferno.so "$dir/" \
    && chmod +x /usr/local/bin/entrypoint.sh /usr/local/bin/statime /usr/local/bin/spotify-event.sh \
    && chmod +x /usr/local/bin/shairport-sync /usr/local/bin/nqptp

WORKDIR /app
COPY --from=zone /out ./
COPY --from=web /web/dist ./wwwroot
VOLUME ["/config"]
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
