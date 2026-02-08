# TDS — SaaS E-commerce pour le marché haïtien

**MedusaJS v2 + PostgreSQL 15 + Redis 7 + Next.js Storefront**

Plateforme de commerce électronique multi-tenant pour Haïti, avec support des paiements mobiles (MonCash/NatCash), conformité fiscale (TCA 10%), et optimisation pour les réseaux hautes latences.

---

## 📚 Documentation

### Démarrage rapide
→ **[QUICK_START.md](./QUICK_START.md)** — Commandes pour démarrer en 5 minutes

### Lot 1 — Infrastructure & Fondations ✅
→ **[LOT_1_SUMMARY.md](./LOT_1_SUMMARY.md)** — Détails complets de l'infrastructure mise en place

### Architecture générale
→ **Voir SDD_V0.1.pdf** (43 pages) pour la vision complète du système

---

## 🚀 Architecture Technique

### Backend (MedusaJS v2)
```
C:\Users\EDY\Downloads\TDS\code\backend\
├── src/
│   ├── api/          → Routes API custom
│   ├── modules/      → Modules métier (products, orders, payments, etc.)
│   ├── workflows/    → Workflows transactionnels
│   ├── subscribers/  → Event listeners
│   └── jobs/         → Background jobs
├── medusa-config.ts  → Configuration principale
├── package.json      → 1247 packages MedusaJS
├── Dockerfile        → Build multi-stage
└── .env              → Secrets (GITIGNORE)
```

### Infrastructure (Docker)
```
┌──────────────────────────────────────┐
│      Docker Compose                  │
├──────────────────────────────────────┤
│ • PostgreSQL 15 (5432)               │
│ • Redis 7 (6379)                     │
│ • MedusaJS Backend (9000)            │
└──────────────────────────────────────┘
```

---

## 💻 Commandes

### Démarrer
```bash
# Infrastructure seulement (PostgreSQL + Redis)
docker compose up postgres redis

# Ou : Stack complète (includes backend build)
docker compose up --build

# Backend local (après infra)
cd backend && npx medusa develop
```

### Développement
```bash
# Migrations DB
cd backend && npx medusa db:migrate

# Générer types TypeScript
cd backend && npx medusa build

# Tests
cd backend && npm run test:unit
```

### Production
```bash
cd backend && npm run build && npm run start
```

---

## 🗄️ Base de Données

### PostgreSQL 15
- **User:** medusa / **Pass:** medusa
- **DB:** medusa_db
- **Migrations:** 60+ appliquées (Lot 1)
- **RLS:** Prêt pour multi-tenant (Lot 2)

Accès :
```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

### Redis 7
- **URL:** redis://localhost:6379
- **Usage:** Cache, Sessions, Job Queue
- **Persistence:** Volume Docker

Accès :
```bash
docker exec -it tds-redis redis-cli
```

---

## 📋 Plan Travail (Work Packages)

| Lot | Titre | Status |
|-----|-------|--------|
| 1 | Infrastructure & Fondations | ✅ COMPLÉTÉ |
| 2 | Multi-tenant Architecture | ⏳ À faire |
| 3 | Modules de Paiement | ⏳ À faire |
| 4 | Gestion de Commandes (FSM) | ⏳ À faire |
| 5 | Devanture Client (Storefront) | ⏳ À faire |
| 6 | Panel Admin (Medusa UI) | ⏳ À faire |
| 7 | Production & Déploiement | ⏳ À faire |
| 8 | Tests & Optimisation | ⏳ À faire |

---

## 🎯 Prochaines Étapes (Lot 2)

### Multi-tenant SaaS
- [ ] Table `tenants` avec RLS
- [ ] `current_app_tenant()` fonction PostgreSQL
- [ ] TenantContextMiddleware (x-tenant-id header)
- [ ] AsyncLocalStorage pour isolation par requête
- [ ] Redis prefixing: `store:{tenant_id}:{key}`
- [ ] Trigger `lock_tenant_id_update` pour immutabilité tenant_id

### Modules Personnalisés
- [ ] Module de paiement abstrait
- [ ] HaitiTaxProvider (calcul TCA 10%)
- [ ] PaymentGateway (MonCash + NatCash)

---

## 📦 Dépendances Principales

- **@medusajs/medusa** `2.13.1` — Commerce engine
- **@medusajs/framework** `2.13.1` — Customization layer
- **typescript** `5.6.2` — Type safety
- **PostgreSQL** `15-alpine` — Data store
- **Redis** `7-alpine` — Cache + Queue
- **Node.js** `20+` — Runtime

---

## 🔒 Configuration Sécurité

### Secrets (Lot 1 — Dev)
```env
JWT_SECRET=dev-jwt-secret-change-in-production
COOKIE_SECRET=dev-cookie-secret-change-in-production
```

⚠️ **À générer en production :**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### CORS
```env
STORE_CORS=http://localhost:8000,http://localhost:3000
ADMIN_CORS=http://localhost:5173,http://localhost:9000
AUTH_CORS=http://localhost:5173,http://localhost:9000
```

---

## 🐛 Troubleshooting

### Port 9000 bloqué (Windows Hyper-V)
```bash
# Hyper-V réserve 8992-9091
# Solution: Utiliser Docker Compose (gère auto les ports)
# Ou: Changer MEDUSA_SERVER_PORT=3000
```

### PostgreSQL ne démarre pas
```bash
docker compose down -v  # Nettoyer volumes
docker compose up postgres
```

### Migrations échouent
```bash
cd backend
npx medusa db:drop  # ⚠️ Destructif
npx medusa db:setup
```

---

## 📞 Support

- **SDD Documentation:** SDD_V0.1.pdf (43 pages)
- **API Docs:** http://localhost:9000/docs (après démarrage)
- **Admin Dashboard:** http://localhost:9000/app

---

## 📝 Licence

Propriétaire — TDS Inc.

---

**Lot 1 : Infrastructure & Fondations** ✅ Complété
**Prêt pour Lot 2 : Multi-tenant Architecture** 🚀
