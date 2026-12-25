# Stage 1: Build React + Vite frontend
FROM node:22-alpine AS web-build
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN mkdir -p /src/api/wwwroot && npm run build

# Stage 2: Publish ASP.NET Core 11 backend
FROM mcr.microsoft.com/dotnet/sdk:11.0 AS api-build
WORKDIR /src
COPY api/Nihongo.Api.csproj api/
RUN dotnet restore api/Nihongo.Api.csproj
COPY api/ api/
COPY --from=web-build /src/api/wwwroot api/wwwroot
RUN dotnet publish api/Nihongo.Api.csproj -c Release -o /app/publish --no-restore

# Stage 3: Minimal production runtime image (~25 MB SQLite + JSON study catalogs included)
FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS runtime
WORKDIR /app
COPY --from=api-build /app/publish .
COPY data ./data

RUN mkdir -p /app/userdata

ENV ASPNETCORE_ENVIRONMENT=Production
ENV ASPNETCORE_URLS=http://0.0.0.0:8080
ENV NIHONGO_SQLSERVER_CONNECTION=off
ENV NIHONGO_DATA_ROOT=/app/data
ENV NIHONGO_USERDATA_DIR=/app/userdata

EXPOSE 8080
ENTRYPOINT ["dotnet", "Nihongo.Api.dll"]
