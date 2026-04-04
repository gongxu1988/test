FROM golang:1.23-alpine AS builder

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -v -ldflags="-s -w" -o main ./cmd/server

FROM alpine:latest

RUN apk add --no-cache ca-certificates tzdata
ENV TZ=Asia/Shanghai

WORKDIR /app

COPY --from=builder /app/main .
COPY --from=builder /app/migrations ./migrations

# 创建 cert 目录和空的 initenv.sh 脚本
RUN mkdir -p /app/cert && \
    echo '#!/bin/sh' > /app/cert/initenv.sh && \
    echo 'echo "initenv.sh executed"' >> /app/cert/initenv.sh && \
    echo 'exit 0' >> /app/cert/initenv.sh && \
    chmod +x /app/cert/initenv.sh

EXPOSE 8080

CMD ["/app/main"]
