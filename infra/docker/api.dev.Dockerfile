# Dev image for the API: Go toolchain + air for hot reload. Source is bind-mounted.
FROM golang:1.26-alpine
RUN apk add --no-cache git && go install github.com/air-verse/air@v1.67.6
WORKDIR /app/apps/api
CMD ["air", "-c", ".air.toml"]
