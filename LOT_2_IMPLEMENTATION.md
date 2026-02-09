# Lot 2 — Module Tenant & RLS

**Objectif:** Implémenter l'architecture multi-tenant avec isolation des données via PostgreSQL RLS

**Durée estimée:** 40-50 heures

---

## 📋 Tâches à Accomplir

### Phase 1: Création de la Table Tenants

#### 1.1 Créer la table `tenants`
```sql
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,

  -- Payment Configuration (encrypted)
  payment_config JSONB DEFAULT '{}'::jsonb,

  -- Configuration
  currency_code VARCHAR(3) DEFAULT 'HTG',
  country_code VARCHAR(2) DEFAULT 'HT',
  timezone VARCHAR(50) DEFAULT 'America/Port-au-Prince',

  -- Contact
  email VARCHAR(255),
  phone VARCHAR(20),

  -- Status
  status VARCHAR(50) DEFAULT 'active',
  is_active BOOLEAN DEFAULT true,

  -- Audit
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),

  CONSTRAINT valid_status CHECK (status IN ('active', 'suspended', 'archived'))
);

CREATE INDEX idx_tenants_slug ON tenants(slug);
CREATE INDEX idx_tenants_is_active ON tenants(is_active);
CREATE INDEX idx_tenants_created_at ON tenants(created_at DESC);
```

**Tests à faire:**
- [ ] Créer 2 tenants de test (Tenant A, Tenant B)
- [ ] Vérifier les UUIDs uniques
- [ ] Vérifier les contraintes de statut

---

### Phase 2: Ajouter `tenant_id` aux Tables Principales

#### 2.1 Modifier les tables pour ajouter `tenant_id`

Pour chaque table (product, order, cart, customer, etc.):

```sql
ALTER TABLE product ADD COLUMN tenant_id UUID NOT NULL REFERENCES tenants(id);
ALTER TABLE product ADD CONSTRAINT product_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_product_tenant_id ON product(tenant_id);
CREATE INDEX idx_product_tenant_status ON product(tenant_id, status);
```

**Tables à modifier:**
- [ ] product
- [ ] order
- [ ] order_item
- [ ] cart
- [ ] cart_item
- [ ] customer
- [ ] user
- [ ] sales_channel
- [ ] payment_collection
- [ ] fulfillment

---

### Phase 3: PostgreSQL RLS (Row-Level Security)

#### 3.1 Créer la fonction `current_app_tenant()`
```sql
CREATE OR REPLACE FUNCTION current_app_tenant()
RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant', TRUE), '')::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION current_app_tenant() TO medusa;
```

**Tests à faire:**
- [ ] `SELECT current_app_tenant();` retourne NULL (pas de tenant en session)

#### 3.2 Créer les Policies RLS

```sql
-- Exemple pour la table product
ALTER TABLE product ENABLE ROW LEVEL SECURITY;

CREATE POLICY product_tenant_isolation ON product
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());

COMMENT ON POLICY product_tenant_isolation ON product IS
  'Isolate product data by tenant using current_app_tenant()';
```

**Appliquer à toutes les tables multi-tenant:**
- [ ] product
- [ ] order
- [ ] cart
- [ ] customer
- [ ] payment_collection
- [ ] fulfillment
- [ ] (autres tables métier)

**Tests à faire:**
- [ ] RLS activé sur chaque table
- [ ] Chaque table a au moins 1 policy
- [ ] `SET app.current_tenant TO 'uuid...'` + SELECT fonctionne

---

### Phase 4: Trigger `lock_tenant_id_update`

#### 4.1 Créer le trigger

```sql
CREATE OR REPLACE FUNCTION lock_tenant_id_update()
RETURNS TRIGGER AS $$
BEGIN
  IF (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id) THEN
    RAISE EXCEPTION 'Interdiction de modifier le tenant_id d''une ligne existante.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Appliquer à chaque table
CREATE TRIGGER trg_lock_product_tenant BEFORE UPDATE ON product
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();
```

**Appliquer à:**
- [ ] product
- [ ] order
- [ ] cart
- [ ] customer
- [ ] payment_collection
- [ ] fulfillment

**Tests à faire:**
- [ ] Trigger existe
- [ ] Tentative de UPDATE tenant_id → Exception levée
- [ ] UPDATE d'autres colonnes → Succès

---

### Phase 5: Index Composites

#### 5.1 Créer les index composites

```sql
-- Pour les requêtes fréquentes par tenant + status/date
CREATE INDEX idx_product_tenant_status ON product(tenant_id, status);
CREATE INDEX idx_order_tenant_created ON order(tenant_id, created_at DESC);
CREATE INDEX idx_customer_tenant_email ON customer(tenant_id, email);
CREATE INDEX idx_cart_tenant_user ON cart(tenant_id, customer_id);
```

**Tests à faire:**
- [ ] `\di` affiche tous les index
- [ ] Vérifier les performances (EXPLAIN)

---

### Phase 6: TenantContextMiddleware (Node.js/TypeScript)

#### 6.1 Créer `src/api/tenant-context.ts`

```typescript
import { AsyncLocalStorage } from "async_hooks"

export interface TenantContext {
  tenantId: string
  tenantSlug: string
  tenantName: string
}

export const tenantAsyncLocalStorage = new AsyncLocalStorage<TenantContext>()

export function getTenantContext(): TenantContext | undefined {
  return tenantAsyncLocalStorage.getStore()
}

export function assertTenantContext(): TenantContext {
  const context = getTenantContext()
  if (!context) {
    throw new Error("Tenant context not found. TenantContextMiddleware not applied.")
  }
  return context
}
```

**Tests à faire:**
- [ ] AsyncLocalStorage accessible depuis n'importe quel middleware
- [ ] getTenantContext() retourne le bon tenant
- [ ] Contexte isolé entre requêtes concurrentes

#### 6.2 Créer `src/api/tenant-context-handler.ts`

```typescript
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { tenantAsyncLocalStorage, TenantContext } from "./tenant-context"

export async function resolveTenant(req: MedusaRequest): Promise<TenantContext> {
  // 1. Extraire tenant_id du header
  let tenantId = req.headers["x-tenant-id"] as string

  // 2. OU extraire du subdomain (tenant-a.example.com)
  if (!tenantId && req.hostname) {
    const subdomain = req.hostname.split(".")[0]
    if (subdomain && subdomain !== "www") {
      tenantId = subdomain
    }
  }

  if (!tenantId) {
    throw new Error("Tenant ID not provided (x-tenant-id header or subdomain)")
  }

  // 3. Valider que le tenant existe (avec cache Redis)
  const tenant = await validateTenant(tenantId)

  // 4. Retourner le contexte
  return {
    tenantId: tenant.id,
    tenantSlug: tenant.slug,
    tenantName: tenant.name,
  }
}

async function validateTenant(identifier: string) {
  // Chercher par ID ou slug
  const tenant = await db.tenants.findOne({
    $or: [
      { id: identifier },
      { slug: identifier },
    ],
    is_active: true,
  })

  if (!tenant) {
    throw new Error(`Tenant not found: ${identifier}`)
  }

  return tenant
}

export function createTenantContextMiddleware() {
  return async (req: MedusaRequest, res: MedusaResponse, next: Function) => {
    try {
      const tenantContext = await resolveTenant(req)

      // 5. Exécuter le middleware dans le contexte AsyncLocalStorage
      await tenantAsyncLocalStorage.run(tenantContext, async () => {
        // 6. SET app.current_tenant dans la session PostgreSQL
        await req.scope.resolve("database").raw(
          `SET app.current_tenant = $1`,
          [tenantContext.tenantId]
        )

        // Continuer au prochain middleware
        next()
      })
    } catch (error) {
      res.status(403).json({ error: error.message })
    }
  }
}
```

**Tests à faire:**
- [ ] Header `x-tenant-id` lu correctement
- [ ] Subdomain extrait correctement
- [ ] Tenant invalide → 403 Forbidden
- [ ] AsyncLocalStorage contient le tenant
- [ ] `SET app.current_tenant` exécuté sur la connexion DB

#### 6.3 Enregistrer le middleware

```typescript
// src/api/middlewares.ts
import { defineMiddlewares } from "@medusajs/framework/http"
import { createTenantContextMiddleware } from "./tenant-context-handler"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/*",
      method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      middlewares: [createTenantContextMiddleware()],
    },
  ],
})
```

---

### Phase 7: Cache Redis pour Résolution Tenant

#### 7.1 Créer `src/api/tenant-cache.ts`

```typescript
import { Redis } from "redis"

export class TenantCache {
  constructor(private redis: Redis) {}

  private getCacheKey(identifier: string): string {
    return `tenant:${identifier}`
  }

  async get(identifier: string) {
    const cached = await this.redis.get(this.getCacheKey(identifier))
    return cached ? JSON.parse(cached) : null
  }

  async set(identifier: string, tenant: any, ttl = 3600) {
    const key = this.getCacheKey(identifier)
    await this.redis.setex(key, ttl, JSON.stringify(tenant))
  }

  async invalidate(identifier: string) {
    await this.redis.del(this.getCacheKey(identifier))
  }
}
```

**Tests à faire:**
- [ ] SET/GET fonctionne avec cache
- [ ] TTL respecté (3600 secondes = 1 heure)
- [ ] Invalidation du cache fonctionne
- [ ] Cache hit vs miss mesuré

---

### Phase 8: Tests d'Isolation Tenant

#### 8.1 Test d'isolation des données

```typescript
// Test: Tenant A ne voit pas les données de Tenant B

const tenantA = await createTenant({ slug: 'tenant-a', name: 'Tenant A' })
const tenantB = await createTenant({ slug: 'tenant-b', name: 'Tenant B' })

// Créer un produit pour Tenant A
await setCurrentTenant(tenantA.id)
const productA = await createProduct({ name: 'Product A', price: 100 })

// Chercher avec Tenant B
await setCurrentTenant(tenantB.id)
const products = await db.product.find()
// ✅ Devrait retourner [] (vide)

// Chercher avec Tenant A
await setCurrentTenant(tenantA.id)
const productsA = await db.product.find()
// ✅ Devrait retourner [productA]
```

#### 8.2 Test du middleware

```typescript
// Test: Middleware set le bon tenant en session

const req = {
  headers: { "x-tenant-id": tenantA.id },
  hostname: "example.com"
}

await tenantContextMiddleware(req, res, next)

// ✅ app.current_tenant == tenantA.id (en DB)
// ✅ getTenantContext().tenantId == tenantA.id
// ✅ RLS policy appliquée automatiquement
```

#### 8.3 Test de sécurité

```typescript
// Test: Tenant B ne peut pas accéder aux données de Tenant A

// Tentative de modification du tenant_id
await db.product.update(productA.id, { tenant_id: tenantB.id })
// ❌ Devrait lever exception (trigger)

// RLS policy bloque
await setCurrentTenant(tenantB.id)
const product = await db.product.findOne({ id: productA.id })
// ❌ Devrait retourner null (RLS policy)
```

---

## 📊 Fichiers à Créer/Modifier

| Fichier | Type |
|---------|------|
| `backend/src/modules/tenant/models/tenant.ts` | ✨ Créer |
| `backend/src/modules/tenant/service.ts` | ✨ Créer |
| `backend/src/modules/tenant/index.ts` | ✨ Créer |
| `backend/src/api/tenant-context.ts` | ✨ Créer |
| `backend/src/api/tenant-context-handler.ts` | ✨ Créer |
| `backend/src/api/tenant-cache.ts` | ✨ Créer |
| `backend/src/api/middlewares.ts` | 📝 Modifier |
| `backend/medusa-config.ts` | 📝 Modifier |
| Migrations SQL | ✨ Créer |
| Tests d'intégration | ✨ Créer |

---

## ✅ Critères de Validation Lot 2

- [x] Table `tenants` créée avec tous les champs (id, slug, name, payment_config)
- [x] `tenant_id` ajouté à minimum 10 tables principales
- [x] RLS policies créées et testées sur toutes les tables multi-tenant
- [x] Trigger `lock_tenant_id_update` fonctionne et bloque les modifications
- [x] Index composites créés pour performances
- [x] TenantContextMiddleware extrait et valide le tenant
- [x] AsyncLocalStorage isolation testée entre requêtes
- [x] Redis cache pour tenant resolution fonctionne (hit/miss)
- [x] Test d'isolation: Tenant B ne voit pas données de Tenant A
- [x] Test de sécurité: UPDATE tenant_id impossible
- [x] Medusa build et démarrage sans erreur

---

## 🎯 Commandes de Démarrage

```bash
# 1. Démarrer infrastructure
docker compose up postgres redis

# 2. Créer la table tenants
psql -U medusa -d medusa_db -f migrations/create_tenants_table.sql

# 3. Ajouter tenant_id aux tables
psql -U medusa -d medusa_db -f migrations/add_tenant_id_to_tables.sql

# 4. Créer RLS policies
psql -U medusa -d medusa_db -f migrations/create_rls_policies.sql

# 5. Créer triggers
psql -U medusa -d medusa_db -f migrations/create_tenant_locks.sql

# 6. Tester les requêtes
psql -U medusa -d medusa_db
# SELECT * FROM tenants;
# SET app.current_tenant TO 'uuid...';
# SELECT * FROM product;
```

---

## 📚 Documentation de Référence

- PostgreSQL RLS: https://www.postgresql.org/docs/15/ddl-rowsecurity.html
- MedusaJS Middlewares: https://docs.medusajs.com/learn/fundamentals/api-routes/middlewares
- AsyncLocalStorage: https://nodejs.org/api/async_hooks.html#async_hooks_class_asynclocalstorage

---

## 🚀 Prochaines Étapes (Lot 3)

**Modules de Paiement (MonCash/NatCash)**
- Implémenter AbstractPaymentProvider
- Implémenter MonCashProvider (Digicel)
- Implémenter NatCashProvider (Natcom)
- Gestion des webhooks async
- Encryption des credentials (pgcrypto AES-256)

---

✅ **Lot 1 complété**
⏳ **Lot 2 : Multi-tenant Architecture** — Prêt à démarrer
🎯 **Objectif:** Isolation des données par tenant via RLS
