# The client, built to static files.
FROM node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS client
WORKDIR /client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
# The commit, for service.version on the browser's telemetry (passed by the publish workflow; empty locally).
ARG SOURCE_REVISION=""
RUN SOURCE_REVISION=$SOURCE_REVISION npm run build

# The server.
FROM mcr.microsoft.com/dotnet/sdk:11.0@sha256:6a14ece77c00a311b43289dd63ba7ae5aec70242374648fb9c32e629a1434f7d AS server
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props .editorconfig ./
COPY src/ src/
# The commit, for service.version in telemetry (passed by the publish workflow; empty locally).
ARG SOURCE_REVISION=""
# The analyzers (Directory.Build.props) run in CI's .NET job; the image build skips them.
RUN dotnet publish src/Pspsps.Server/Pspsps.Server.csproj -c Release -o /app -p:SourceRevisionId=$SOURCE_REVISION -p:RunAnalyzers=false

FROM mcr.microsoft.com/dotnet/aspnet:11.0@sha256:ec42ae2b180bd5ac1bb71d9aa746edacde13428a75ebc4d859917742a63edc30
WORKDIR /app
COPY --from=server /app ./
COPY --from=client /client/dist ./wwwroot
# The room editor (an Angular app, built after the game's pages), under /admin-app; the server serves its page at /admin/rooms.
COPY --from=client /client/dist-admin/browser ./wwwroot/admin-app
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080
# HTTP, then Orleans' silo-to-silo and gateway ports.
EXPOSE 8080 11111 30000
ENTRYPOINT ["dotnet", "Pspsps.Server.dll"]
