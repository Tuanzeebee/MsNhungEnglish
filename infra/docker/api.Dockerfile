# Production API image: static binary on distroless (~15 MB), runs as non-root.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download
COPY apps/api/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM gcr.io/distroless/static-debian12:nonroot
LABEL app=msnhung
COPY --from=build /out/api /api
EXPOSE 8080
USER nonroot
HEALTHCHECK --interval=30s --timeout=3s --start-period=30s --start-interval=2s CMD ["/api", "healthcheck"]
ENTRYPOINT ["/api"]
