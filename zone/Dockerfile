# Player-d zone: .NET 8 API serving the zone WebGUI.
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

FROM mcr.microsoft.com/dotnet/aspnet:8.0
ARG VERSION=dev
ENV PLAYERD_VERSION=$VERSION \
    ASPNETCORE_HTTP_PORTS= \
    PLAYERD_ZONE_NAME=Zone \
    PLAYERD_DANTE_NAME=pd-zone \
    PLAYERD_CHANNELS=2 \
    PLAYERD_SPEAKERS=Main
WORKDIR /app
COPY --from=zone /out ./
COPY --from=web /web/dist ./wwwroot
VOLUME ["/config"]
ENTRYPOINT ["dotnet", "PlayerD.Zone.dll"]
