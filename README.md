# Turbo Microservices

Fullstack microservice boilerplate on **Turborepo + pnpm workspaces**.

```
 Browser ──► web (Next.js 16, :3000)
               │  Server Components / Server Actions (fetch)
               ▼
         api-gateway (NestJS HTTP, :4000/api)   ← validation, RPC → HTTP error mapping
               │  TCP (request/response)
               ▼
         user-service (NestJS microservice, tcp :4001) ──► PostgreSQL (db: user_service, Prisma)
               │  Redis pub/sub (events: user.created, user.deleted)
               ▼
         notification-service (NestJS microservice, Redis)
```

## Structure

```
apps/
  web/                    Next.js App Router UI (uses @repo/ui, @repo/contracts)
  api-gateway/            Public HTTP API, forwards to services via ClientProxy (TCP)
  user-service/           Owns the users table (Prisma + Postgres), emits domain events
  notification-service/   Consumes events from Redis
packages/
  contracts/              Message patterns, event names, DTO types shared by every app
  ui/                     Shared React components
  typescript-config/      base / nestjs / nextjs / library tsconfigs
  eslint-config/          Flat ESLint configs: base / nest / react / next
docker/                   Postgres init script + Dockerfiles (turbo prune)
```

## Getting started

Requirements: Node >= 20, pnpm (`corepack enable`), Docker (for Postgres + Redis).

```bash
corepack enable
pnpm install

# env files (one per app)
for d in apps/*; do cp $d/.env.example $d/.env; done

# Postgres + Redis
pnpm infra:up

# create tables
pnpm db:deploy          # apply existing migrations
# when you change schema.prisma:
pnpm db:migrate         # prisma migrate dev

# run everything in watch mode
pnpm dev
```

Open http://localhost:3000. API: `GET /api/health`, `GET|POST /api/users`, `GET|DELETE /api/users/:id` on http://localhost:4000.
Create a user and watch the notification-service log print the welcome-email event.

## Common commands

| Command                                       | What it does                                  |
| --------------------------------------------- | --------------------------------------------- |
| `pnpm dev`                                    | Run all apps (builds `@repo/contracts` first) |
| `pnpm dev --filter=api-gateway...`            | Run one app plus its dependencies             |
| `pnpm build` / `pnpm lint` / `pnpm typecheck` | Cached across the monorepo by Turborepo       |
| `pnpm --filter user-service db:studio`        | Prisma Studio                                 |
| `docker compose --profile apps up --build`    | Run the whole stack in containers             |

## Adding a new service

1. Copy `apps/notification-service` (event consumer) or `apps/user-service` (TCP + DB) to `apps/<name>` and rename it in `package.json`.
2. Add its patterns/events/types to `packages/contracts/src` and export them from `index.ts`.
3. Register a `ClientsModule` client for it in `api-gateway` and add a controller.
4. If it stores data, give it its own database in `docker/postgres/init.sql` (database-per-service).

## Conventions

- Services never import each other, only `@repo/contracts`.
- Request/response goes over TCP (`client.send`); side effects go over Redis events (`client.emit`).
- Services throw `RpcException({ statusCode, message })`; the gateway's `rpc()` helper maps it to an HTTP error and adds a timeout.
- To switch transport (RabbitMQ, Kafka, NATS), change only the `Transport.*` options; handlers stay the same.
