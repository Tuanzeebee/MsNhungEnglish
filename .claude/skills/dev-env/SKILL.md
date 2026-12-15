---
name: dev-env
description: Start the local dev environment (Docker services, migrations, seed) and print the service URLs. Run manually with /dev-env.
disable-model-invocation: true
---

# Start the dev environment

1. Check Docker: `docker info --format '{{.ServerVersion}}'`. If it fails, ask the user to open Docker Desktop and wait until it is running. Don't try to install anything.
2. Run `make dev`. It creates `.env` from `.env.example` if missing, runs `docker compose up -d --build --wait`, then migrations.
3. Seed: `make seed`. If it fails with "SEED_TEACHER_PASSWORD is required", tell the user to set it in `.env` themselves. Never read or write `.env`.
4. Run `curl -fsS http://localhost:8080/healthz`. Expect `{"status":"ok"}`.
5. Run `make ps`, then print:
   | Service        | URL                                              |
   | -------------- | ------------------------------------------------ |
   | Web            | http://localhost:3000                            |
   | API            | http://localhost:8080/healthz                    |
   | Mailpit        | http://localhost:8025                            |
   | S3 (SeaweedFS) | http://localhost:9000 · UI http://localhost:9333 |
6. If a service is unhealthy, show `make logs s=<service>` (last 50 lines) and diagnose before retrying.
