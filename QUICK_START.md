# 🚀 Quick Start — Lot 1

## Prérequis
- Docker Desktop (installé ✅)
- Node.js 20+ (installé ✅)
- Port 7001 libre (ou remplacer dans `.env`)

---

## Démarrage Rapide (5 minutes)

### 1. Démarrer l'infrastructure
```bash
cd C:\Users\EDY\Downloads\TDS\code
docker compose up -d postgres redis
```

Vérifier :
```bash
docker compose ps
# STATUT: postgres et redis "Up (healthy)"
```

### 2. Démarrer le Backend MedusaJS
```bash
cd backend
npm install  # Déjà fait en Lot 1
npx medusa develop
```

Output attendu :
```
[Watcher] Watching filesystem to reload dev server on file change
✔ Server is ready on port: 9000 – XXXms
Admin URL → http://localhost:9000/app
```

### 3. Tester
```bash
# Health check
curl http://localhost:9000/health
# Expected: OK

# Dans le navigateur
http://localhost:9000/health
http://localhost:9000/app  # Admin dashboard
```

---

## Arrêter tout
```bash
# Terminal backend
Ctrl+C

# Docker
docker compose down
```

---

## Problème : Port 9000 bloqué ?

Si vous avez l'erreur `EADDRINUSE: address already in use :::9000` :

```bash
# Option 1: Utiliser port alternatif
MEDUSA_SERVER_PORT=3000 npx medusa develop

# Option 2: Libérer le port
netstat -ano | findstr :9000
taskkill /PID <PID> /F

# Option 3: Utiliser Docker Compose (gère mieux les ports)
docker compose up --build
```

---

## Architecture Lot 1

```
Infrastructure (Docker):
├── PostgreSQL 15    [5432]
├── Redis 7          [6379]
└── MedusaJS v2      [9000]

Fichiers clés:
├── backend/medusa-config.ts      (config principale)
├── backend/package.json            (1247 packages installés)
├── backend/.env                    (dev credentials)
├── docker-compose.yml              (orchestration)
└── LOT_1_SUMMARY.md                (documentation complète)
```

---

## Base de données

**Connecté automatiquement** (migrations appliquées en Lot 1)

Accès manuel :
```bash
# PostgreSQL
docker exec -it tds-postgres psql -U medusa -d medusa_db

# Redis
docker exec -it tds-redis redis-cli
```

---

## Prochaine étape : Lot 2
Quand prêt, commencer par **Multi-tenant Architecture** :
- [ ] Créer table `tenants` avec RLS
- [ ] TenantContextMiddleware
- [ ] Isoler les données par tenant_id

---

✅ **Lot 1 complété !**
