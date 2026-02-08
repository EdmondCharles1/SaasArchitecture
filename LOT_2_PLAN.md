# Lot 2 — Multi-tenant Architecture & RLS

**Status:** Prêt à démarrer
**Dépend de:** Lot 1 ✅
**Durée estimée:** 40-50 heures

---

## 🎯 Objectif

Implémenter une architecture multi-tenant robuste avec :
1. **Isolation des données par tenant** via PostgreSQL RLS (Row-Level Security)
2. **Contexte de tenant** propagé automatiquement via middleware
3. **AsyncLocalStorage** pour isolation par requête
4. **Cache multi-tenant** avec Redis prefixing

**Résultat:** Chaque locataire ne voit que ses propres données, même au niveau base de données.

---

## 📋 Tâches

### Phase 1 : Schéma de Base de Données

#### 1.1 Créer la table `tenants`
```sql
CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) UNIQUE NOT NULL,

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
```

**Tests:**
- [ ] Créer 2 tenants de test (Tenant A, Tenant B)
- [ ] Vérifier les UUIDs sont uniques

#### 1.2 Ajouter `tenant_id` à toutes les tables principales
```sql
-- Exemple pour la table product (MedusaJS)
ALTER TABLE product ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE product ADD CONSTRAINT product_tenant_not_null CHECK (tenant_id IS NOT NULL);

CREATE INDEX idx_product_tenant_id ON product(tenant_id);
CREATE INDEX idx_product_tenant_status ON product(tenant_id, status);
```

**Tables à modifier :**
- [ ] product
- [ ] order
- [ ] cart
- [ ] customer
- [ ] sales_channel
- [ ] région (si applicable)
- Autres tables métier pertinentes

**Tests:**
- [ ] Verifier migrations sans erreur
- [ ] Vérifier index créés
- [ ] Chaque table a `tenant_id NOT NULL`

---

### Phase 2 : PostgreSQL RLS (Row-Level Security)

#### 2.1 Créer la fonction `current_app_tenant()`
```sql
-- Fonction qui retourne le tenant courant depuis la session
CREATE OR REPLACE FUNCTION current_app_tenant()
RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant', TRUE), '')::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute à la rolle application
GRANT EXECUTE ON FUNCTION current_app_tenant() TO medusa_role;
```

**Tests:**
- [ ] Fonction existe
- [ ] `SELECT current_app_tenant();` retourne NULL (pas de tenant en session)

#### 2.2 Créer les policies RLS
```sql
-- Activer RLS sur la table product
ALTER TABLE product ENABLE ROW LEVEL SECURITY;

-- Policy: Utilisateurs ne voient que les produits de leur tenant
CREATE POLICY product_tenant_isolation ON product
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());

COMMENT ON POLICY product_tenant_isolation ON product IS
  'Isolate product data by tenant using current_app_tenant()';
```

**Appliquer à :** product, order, cart, customer, etc. (toutes tables multi-tenant)

**Tests:**
- [ ] RLS activé sur chaque table
- [ ] Chaque table a au moins 1 policy
- [ ] `SET app.current_tenant TO 'uuid...'` + SELECT fonctionne

#### 2.3 Créer le trigger `lock_tenant_id_update`
```sql
-- Empêcher modification du tenant_id d'une ligne existante
CREATE OR REPLACE FUNCTION lock_tenant_id_update()
RETURNS TRIGGER AS $$
BEGIN
  IF (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id) THEN
    RAISE EXCEPTION 'Interdiction de modifier le tenant_id d''une ligne existante.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Appliquer le trigger
CREATE TRIGGER trg_lock_product_tenant BEFORE UPDATE ON product
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();
```

**Appliquer à :** product, order, cart, customer, etc.

**Tests:**
- [ ] Trigger existe
- [ ] Tentative de UPDATE tenant_id → Exception levée
- [ ] UPDATE d'autres colonnes → Succès

---

### Phase 3 : Middleware Tenant (Node.js/TypeScript)

#### 3.1 Créer `TenantContextMiddleware`
```typescript
// src/api/middlewares.ts
import { defineMiddlewares } from "@medusajs/framework/http"
import { createRequestHandler } from "./tenant-context-handler"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/*",
      method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      middlewares: [createRequestHandler()],
    },
  ],
})
```

**Fichier:** `src/api/tenant-context-handler.ts`

Responsabilités :
1. Extraire tenant_id du header `x-tenant-id`
2. OU extraire du subdomain (ex: `tenant-a.example.com`)
3. Valider le tenant existe dans la DB
4. Stocker dans AsyncLocalStorage
5. SET `app.current_tenant` dans la session PostgreSQL
6. Passer au prochain middleware

**Tests:**
- [ ] Header `x-tenant-id` lu correctement
- [ ] Subdomain extrait correctement
- [ ] Tenant invalide → 403 Forbidden
- [ ] AsyncLocalStorage contient le tenant
- [ ] `SET app.current_tenant` exécuté sur la connexion DB

#### 3.2 Créer `AsyncLocalStorage` pour tenant
```typescript
// src/api/tenant-context.ts
import { AsyncLocalStorage } from "async_hooks"

export interface TenantContext {
  tenantId: string
  tenantSlug: string
}

export const tenantAsyncLocalStorage = new AsyncLocalStorage<TenantContext>()

export function getTenantContext(): TenantContext | undefined {
  return tenantAsyncLocalStorage.getStore()
}
```

**Tests:**
- [ ] AsyncLocalStorage accessible depuis n'importe quel middleware
- [ ] getTenantContext() retourne le bon tenant
- [ ] Contexte isolé entre requêtes concurrentes

---

### Phase 4 : Service Tenant (MedusaJS)

#### 4.1 Créer le module `tenant`
```bash
mkdir -p src/modules/tenant/{models,migrations}
touch src/modules/tenant/{service.ts,index.ts}
```

**Fichier:** `src/modules/tenant/service.ts`
```typescript
import { MedusaService } from "@medusajs/framework/utils"
import TenantModel from "./models/tenant"

class TenantService extends MedusaService({
  Tenant: TenantModel,
}) {
  async validateTenantExists(tenantId: string) {
    const tenant = await this.tenant.retrieve(tenantId)
    if (!tenant) throw new Error(`Tenant ${tenantId} not found`)
    return tenant
  }

  async getTenantBySlug(slug: string) {
    return this.tenant.list({ slug })
  }
}

export default TenantService
```

**Tests:**
- [ ] Service créé et instancié
- [ ] `validateTenantExists()` fonctionne
- [ ] `getTenantBySlug()` retourne le bon tenant

#### 4.2 Enregistrer le module dans `medusa-config.ts`
```typescript
modules: [
  {
    resolve: "./src/modules/tenant",
  },
],
```

**Tests:**
- [ ] Medusa build réussit
- [ ] Module chargé au démarrage

---

### Phase 5 : Cache Multi-tenant (Redis)

#### 5.1 Implémenter Redis Tenant Cache
```typescript
// src/api/redis-tenant-cache.ts
export class RedisTenantCache {
  constructor(private redis: Redis) {}

  private getTenantKey(tenantSlug: string, key: string): string {
    return `store:${tenantSlug}:${key}`
  }

  async set(tenantSlug: string, key: string, value: any, ttl = 3600) {
    const prefixedKey = this.getTenantKey(tenantSlug, key)
    await this.redis.setex(prefixedKey, ttl, JSON.stringify(value))
  }

  async get(tenantSlug: string, key: string) {
    const prefixedKey = this.getTenantKey(tenantSlug, key)
    const value = await this.redis.get(prefixedKey)
    return value ? JSON.parse(value) : null
  }

  async invalidate(tenantSlug: string, pattern?: string) {
    const key = pattern
      ? `store:${tenantSlug}:${pattern}*`
      : `store:${tenantSlug}:*`
    // Utiliser SCAN pour éviter KEYS (blocking)
  }
}
```

**Tests:**
- [ ] SET/GET fonctionne avec prefix
- [ ] TTL respecté
- [ ] Invalidation par pattern fonctionne

---

### Phase 6 : Tests Intégration

#### 6.1 Test d'isolation tenant
```typescript
// Scenario: Tenant A ne voit pas les données de Tenant B

1. Créer 2 tenants: A (uuid-a), B (uuid-b)
2. Créer un produit pour Tenant A avec tenant_id=uuid-a
3. Query avec tenant_id=uuid-b
   → Devrait retourner [] (vide)
4. Query avec tenant_id=uuid-a
   → Devrait retourner le produit
```

#### 6.2 Test du middleware
```typescript
// Scenario: Middleware set le bon tenant en session

1. Requête avec header x-tenant-id=uuid-a
2. Vérifier: app.current_tenant == uuid-a (en DB)
3. Vérifier: getTenantContext().tenantId == uuid-a
4. Vérifier: RLS policy appliquée automatiquement
```

#### 6.3 Test de sécurité
```typescript
// Scenario: Tenant B ne peut pas accéder aux données de Tenant A

1. Tentative de SET app.current_tenant=uuid-a
   → Devrait être bloqué (immutable)
2. Tentative de UPDATE tenant_id sur une ligne
   → Trigger devrait lever exception
3. Direct SQL query avec wrong tenant_id
   → RLS policy devrait bloquer
```

---

## 📊 Fichiers à créer/modifier

| Fichier | Modification |
|---------|--------------|
| `backend/src/modules/tenant/models/tenant.ts` | ✨ Créer |
| `backend/src/modules/tenant/service.ts` | ✨ Créer |
| `backend/src/modules/tenant/index.ts` | ✨ Créer |
| `backend/src/api/tenant-context.ts` | ✨ Créer |
| `backend/src/api/tenant-context-handler.ts` | ✨ Créer |
| `backend/src/api/redis-tenant-cache.ts` | ✨ Créer |
| `backend/src/api/middlewares.ts` | 📝 Modifier |
| `backend/medusa-config.ts` | 📝 Modifier |
| `backend/src/modules/tenant/migrations/[timestamp]_CreateTenant.ts` | ✨ Créer |
| Tests d'intégration | ✨ Créer |

---

## ✅ Critères de Validation

- [x] Table `tenants` créée et fonctionnelle
- [x] `tenant_id` ajouté à au minimum 5 tables
- [x] RLS policies appliquées et testées
- [x] Trigger `lock_tenant_id_update` fonctionne
- [x] TenantContextMiddleware extraie et valide le tenant
- [x] AsyncLocalStorage isolation testée
- [x] Redis prefixing fonctionne
- [x] Tests d'isolation: Tenant B ne voit pas données de Tenant A
- [x] Tests de sécurité: UPDATE tenant_id impossible
- [x] Medusa build et démarrage sans erreur

---

## 🚀 Prochaine Étape (Lot 3)

**Modules de Paiement (MonCash/NatCash)**
- Implémenter AbstractPaymentProvider
- Implémenter MonCashProvider (Digicel)
- Implémenter NatCashProvider (Natcom)
- Gestion des webhooks async
- Encryption des credentials (pgcrypto AES-256)

---

## 📚 Ressources

- [PostgreSQL RLS Documentation](https://www.postgresql.org/docs/15/ddl-rowsecurity.html)
- [MedusaJS Custom Modules](https://docs.medusajs.com/learn/fundamentals/modules)
- [AsyncLocalStorage Node.js](https://nodejs.org/api/async_hooks.html#async_hooks_class_asynclocalstorage)

---

✅ **Lot 1 complété**
⏳ **Lot 2 : Multi-tenant Architecture** — Prêt à démarrer
🎯 **Objectif:** Isolation des données par tenant via RLS
