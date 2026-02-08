# Lot 1 — Infrastructure & Fondations ✅ COMPLÉTÉ

**Date:** 8 février 2026
**Status:** Prêt pour développement
**Durée totale:** ~4 heures

---

## 🎯 Objectif
Mettre en place l'environnement de développement complet avec MedusaJS v2, PostgreSQL 15, Redis 7, orchestrés via Docker Compose. À la fin, le serveur Medusa démarre et répond aux requêtes.

---

## ✅ Livrables

### 1. Structure MedusaJS v2
```
backend/
├── src/
│   ├── api/              # Routes API custom
│   │   └── middlewares.ts
│   ├── modules/          # Modules métier (pour Lot 2+)
│   ├── workflows/        # Workflows Medusa
│   ├── subscribers/      # Event listeners
│   ├── jobs/             # Background jobs
│   ├── links/            # Module links
│   ├── scripts/          # CLI scripts
│   └── admin/            # Admin UI extensions
├── medusa-config.ts      # Configuration principale
├── tsconfig.json         # TypeScript
├── package.json          # Dépendances (MedusaJS v2.13.1)
├── .npmrc                # Hoisting config
├── .dockerignore
└── Dockerfile            # Multi-stage build
```

### 2. Infrastructure Docker
- **PostgreSQL 15-alpine** : Base de données principale
  - Utilisateur: `medusa` / Mot de passe: `medusa`
  - Nom base: `medusa_db`
  - Healthcheck: ✅ passant
  - Volume persistant: `postgres_data`

- **Redis 7-alpine** : Cache + Session + Job queue
  - URL: `redis://localhost:6379`
  - Healthcheck: ✅ passant
  - Volume persistant: `redis_data`

- **Backend MedusaJS** : Serveur Commerce
  - Port: `7001` (7001 au lieu de 9000 pour Windows Hyper-V)
  - Dépend de: PostgreSQL + Redis healthy
  - Entrypoint: Migrations auto avant démarrage

### 3. Migrations Base de Données
✅ Toutes 60+ migrations MedusaJS v2 appliquées :
- stock_location (4 migrations)
- inventory (4 migrations)
- product (13 migrations)
- pricing (16 migrations)
- promotion (16 migrations)
- customer (5 migrations)
- sales_channel (1 migration)
- cart (13 migrations)
- region (3 migrations)
- api_key (4 migrations)
- store (5 migrations)
- tax (4 migrations)
- currency (2 migrations)
- payment (11 migrations)
- order (27 migrations)
- settings (1 migration)
- auth (3 migrations)
- user (3 migrations)
- fulfillment (9 migrations)
- notification (7 migrations)
- workflows (7 migrations)

**Liens créés :** 23 link tables pour les relations cross-module

### 4. Configuration & Variables d'Environnement

#### `backend/.env`
```env
NODE_ENV=development
DATABASE_URL=postgres://medusa:medusa@localhost:5432/medusa_db
REDIS_URL=redis://localhost:6379
JWT_SECRET=dev-jwt-secret-change-in-production
COOKIE_SECRET=dev-cookie-secret-change-in-production
STORE_CORS=http://localhost:8000,http://localhost:3000
ADMIN_CORS=http://localhost:5173,http://localhost:7001
AUTH_CORS=http://localhost:5173,http://localhost:7001
MEDUSA_BACKEND_URL=http://localhost:7001
MEDUSA_SERVER_PORT=7001
```

#### Fichiers de configuration
- `.env` — Secrets + connexions (⚠️ GITIGNORE)
- `.env.example` — Template (✅ versionnée)
- `.gitignore` — Règles standard Node + Docker

### 5. Dépendances Installées
**1247 packages npm** incluant :
- `@medusajs/medusa` v2.13.1
- `@medusajs/framework` v2.13.1
- `@medusajs/cli` v2.13.1
- `@medusajs/admin-sdk` v2.13.1
- `typescript` v5.6.2
- `ts-node` v10.9.2 (pour dev)

---

## 🚀 Démarrage

### Option 1 : Local (npm)
```bash
cd backend
npm install  # Déjà fait
npx medusa db:migrate  # Déjà exécuté
npx medusa develop   # Serveur dev sur port 7001
```

### Option 2 : Docker Compose
```bash
# À la racine du projet
docker compose up --build

# Services:
# - PostgreSQL:  localhost:5432
# - Redis:       localhost:6379
# - Backend:     localhost:7001
# - Admin UI:    localhost:7001/app
```

---

## 📊 Tests de Validation

### ✅ Postgres
```bash
docker exec tds-postgres pg_isready -U medusa -d medusa_db
# Output: /var/run/postgresql:5432 - accepting connections
```

### ✅ Redis
```bash
docker exec tds-redis redis-cli ping
# Output: PONG
```

### ✅ Medusa Build
```bash
cd backend && npx medusa build
# Output: Backend build completed successfully
#         Frontend build completed successfully
```

### ✅ Medusa Migrations
```bash
cd backend && npx medusa db:migrate
# Output: Migrations completed, Links sync completed
```

---

## ⚠️ Notes Importantes

### Port 9000 → 7001 sur Windows
Le port 9000 est réservé par Hyper-V (plage 8992-9091 exclus par défaut).
**Solution appliquée :** Utiliser le port 7001 partout (config Medusa + env vars + Docker).

### Local Event Bus (Dev Only)
```
⚠️  Local Event Bus installed. This is not recommended for production.
```
Pour la production (Lot 7), migrer vers Redis event bus avec `@medusajs/event-bus-redis`.

### Locking Module
```
ℹ️  Locking module: Using "in-memory" as default.
```
Pour la production, utiliser `@medusajs/locking-distributed` (Redis-based).

---

## 📁 Fichiers Clés

| Fichier | Purpose |
|---------|---------|
| `medusa-config.ts` | Config principale (DB, Redis, CORS, ports) |
| `docker-compose.yml` | Orchestration 3 services |
| `backend/Dockerfile` | Build du backend (npm install → build → run) |
| `docker-entrypoint.sh` | Auto-migrations avant démarrage |
| `.env` | ⚠️ Secrets (GITIGNORE) |
| `.env.example` | 📋 Template public |

---

## 🔄 Prochaines Étapes (Lot 2)

1. **Multi-tenant architecture**
   - Créer table `tenants` avec RLS
   - TenantContextMiddleware (x-tenant-id header)
   - AsyncLocalStorage pour isolation de session

2. **Row Level Security (RLS)**
   - `current_app_tenant()` fonction PostgreSQL
   - Policies sur toutes les tables (product, order, etc.)
   - Trigger `lock_tenant_id_update`

3. **Redis multi-tenant**
   - Key prefixing : `store:{tenant_id}:{key}`
   - Cache-first tenant resolution

---

## 📝 Commandes Rapides

```bash
# Démarrer l'infra (local)
docker compose up postgres redis

# Migrations
cd backend && npx medusa db:migrate

# Développement
cd backend && npx medusa develop

# Production build
cd backend && npx medusa build && npm run start

# Tests de connexion
curl http://localhost:7001/health
docker exec tds-postgres psql -U medusa -d medusa_db -c "SELECT version();"
docker exec tds-redis redis-cli PING
```

---

## 📊 Status: LOT 1 COMPLETE ✅

- [x] Structure MedusaJS v2
- [x] Docker Compose (PostgreSQL + Redis)
- [x] npm install (1247 packages)
- [x] Database migrations (60+)
- [x] Configuration (.env, medusa-config.ts)
- [x] Dockerfile multi-stage
- [x] Healthchecks passing
- [x] Ready for Lot 2

**Prêt à commencer Lot 2 (Multi-tenant & RLS)** 🚀
