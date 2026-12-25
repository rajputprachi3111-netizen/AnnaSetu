# Food Donation Connect

Real-time, location-aware platform connecting surplus food donors (hostels, messes, restaurants, banquet halls) with verified NGOs and volunteer fleets.

## Architecture

- **Frontend (`frontend/`):** React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons + Leaflet (OpenStreetMap) + Socket.io Client.
- **Backend (`backend/`):** Node.js + Express + TypeScript + Socket.io + JWT + `node-cron`.
- **Database:**
  - **PostgreSQL + PostGIS** (`backend/sql/001_schema.sql`, `backend/sql/002_seed.sql`) when `DATABASE_URL` is configured.
  - **Built-in SQLite (`node:sqlite`)** automatic fallback (`backend/data/fdc.sqlite`) when `DATABASE_URL` is unset, so the full stack runs locally with zero external DB setup.

## Quick Start

```bash
# 1. Seed local database (optional; auto-seeds on server start)
npm run seed

# 2. Start Backend API (port 4000)
npm run dev:backend

# 3. Start Frontend Dev Server (port 5173)
npm run dev:frontend
```

## Demo Accounts (Kot Kapura, Punjab)

| Role | Email | Password |
| :--- | :--- | :--- |
| Donor (*Boys Hostel #2*) | `donor@fdc.demo` | `demo1234` |
| NGO (*Helping Hands NGO*, 80G) | `ngo@fdc.demo` | `demo1234` |

## Build & Test

```bash
npm run build
npm test
```
