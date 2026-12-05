# LIDL CB — Predictive Manufacturing & Production Planning System

Cloud-hosted manufacturing ERP & deterministic predictive planning system for wooden furniture and handicraft manufacturing.

## Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind CSS (`frontend/`)
- **Backend**: Node.js + Express + TypeScript + Zod (`backend/`)
- **Database**: Cloud PostgreSQL 18 (Neon) + Prisma ORM (`backend/prisma/schema.prisma`)

## 11-Stage Configurable Pipeline
1. `WOOD` → 2. `RAW` → 3. `CNC` → 4. `SANDING` → 5. `CHECKING` → 6. `OILING` → 7. `SHRINK_WRAP` → 8. `BOXES_PACKING` → 9. `READY_TO_DISPATCH` → 10. `DISPATCHED_TO_STORE` → 11. `TOTAL_IN_STORE`

## Local Development
```bash
# Backend
npm --prefix backend install
npx --prefix backend prisma migrate deploy
npm --prefix backend run prisma:seed
npm run dev:backend

# Frontend
npm --prefix frontend install
npm run dev:frontend
```

## Verification & Tests
```bash
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend test
```

## Cloud Deployment & Automated Backups
1. Configure `backend/.env` with your production `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CORS_ORIGIN` (HTTPS origin).
2. Neon PostgreSQL provides continuous point-in-time restore (`history_retention_seconds`) and automated snapshots; schedule daily logical backups via `pg_dump "$DIRECT_URL" > backup.sql` if off-site archival is required.
3. Deploy via `docker compose up -d --build` behind a TLS-terminating reverse proxy (HTTPS).
