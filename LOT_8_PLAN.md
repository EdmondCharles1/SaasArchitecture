# LOT 8: User Authentication & Profile Management

## Overview
Complete the customer and admin authentication flows by implementing login, logout, and profile management endpoints. Build on the existing multi-tenant auth infrastructure established in Lot 4.

## Current State Analysis
✅ **Already Implemented:**
- User registration (POST /store/auth/register, POST /admin/tenants/register)
- JWT token generation with tenant isolation
- Multi-tenant authentication architecture with RLS
- Database schemas with proper tenant isolation
- TenantAuthService for user operations
- Secure password hashing (scrypt-kdf)
- Comprehensive middleware chain

❌ **Missing (Lot 8 scope):**
- Login endpoints (customer & admin) - **CRITICAL**
- Current user profile endpoints (/me)
- Logout/session invalidation
- Password reset flow
- User profile update endpoints
- Admin user management endpoints

## Implementation Plan

### Phase 1: Core Login Flow (Days 1-2)

#### 1.1 Customer Login Endpoint
**File:** `backend/src/api/store/auth/login/route.ts`

**Endpoint:** `POST /store/auth/login`
```
Request:
{
  "email": "customer@example.com",
  "password": "securepassword"
}

Response (201):
{
  "user": {
    "id": "uuid",
    "email": "customer@example.com",
    "role": "customer"
  },
  "token": "eyJhbGciOiJIUzI1NiIs..."
}

Response (401):
{
  "message": "Invalid email or password"
}
```

**Implementation Steps:**
1. Extract email and password from request body
2. Call `TenantAuthService.authenticateWithTenant(email, password, tenant_id)`
3. Generate JWT token using generate-tenant-jwt workflow
4. Return user + token or 401 error

**Security:**
- No email enumeration (generic error message for both invalid email & password)
- Password never returned in response
- Tenant context validation via middleware
- Rate limiting (future enhancement)

#### 1.2 Admin/Merchant Login Endpoint
**File:** `backend/src/api/admin/auth/login/route.ts`

**Endpoint:** `POST /admin/auth/login`
```
Request:
{
  "email": "merchant@example.com",
  "password": "securepassword"
}

Response (201):
{
  "user": {
    "id": "uuid",
    "email": "merchant@example.com",
    "role": "admin"
  },
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

**Implementation:**
- Same as customer login but validates role="admin"
- Uses same TenantAuthService.authenticateWithTenant()
- Token includes role="admin" in JWT payload

#### 1.3 Get Current User Profile
**File:** `backend/src/api/store/auth/me/route.ts`
**File:** `backend/src/api/admin/auth/me/route.ts`

**Endpoints:**
- `GET /store/auth/me` (customer profile)
- `GET /admin/auth/me` (admin profile)

**Response (200):**
```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "role": "customer",
    "created_at": "2026-02-01T10:00:00Z"
  }
}
```

**Implementation:**
1. Extract user from JWT token (already in request via middleware)
2. Call `TenantAuthService.getUserWithTenant(user_id, tenant_id)`
3. Return user profile

**Authentication:** Requires valid JWT token (protected by tenant-auth-middleware)

---

### Phase 2: Logout & Session Management (Day 2)

#### 2.1 Logout Endpoints
**Files:**
- `backend/src/api/store/auth/logout/route.ts`
- `backend/src/api/admin/auth/logout/route.ts`

**Endpoints:**
- `POST /store/auth/logout`
- `POST /admin/auth/logout`

**Response (200):**
```json
{
  "message": "Logged out successfully"
}
```

**Implementation (Stateless JWT):**
1. Since JWT is stateless, logout is primarily client-side (delete token)
2. Optional: Implement token blacklist in Redis for forced logout
3. Return 200 success response

**Token Blacklist (Optional - for true session invalidation):**
- Store token jti (JWT ID) in Redis with expiration = token expiration time
- On middleware, check if jti is in blacklist
- Adds server-side session control but increases latency

---

### Phase 3: Password Management (Days 3-4)

#### 3.1 Forgot Password Request
**File:** `backend/src/api/store/auth/forgot-password/route.ts`

**Endpoint:** `POST /store/auth/forgot-password`
```
Request:
{
  "email": "customer@example.com"
}

Response (200):
{
  "message": "If email exists, a password reset link has been sent"
}
```

**Implementation:**
1. Accept email address (no authentication required)
2. Check if user exists in tenant
3. If exists: Generate 6-character alphanumeric reset token
4. Store reset_token + reset_token_expires in password_reset_tokens table
5. Send email with reset link: `/reset-password?token=ABC123&email=user@example.com`
6. Always return 200 (don't enumerate users)

**Database Migration:**
```sql
CREATE TABLE password_reset_tokens (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  token varchar(255) NOT NULL,
  expires_at timestamp NOT NULL,
  used_at timestamp,
  created_at timestamp DEFAULT now(),
  FOREIGN KEY (tenant_id) REFERENCES tenant(id),
  FOREIGN KEY (user_id) REFERENCES "user"(id),
  UNIQUE(token)
);
CREATE INDEX idx_password_reset_tokens_tenant_token ON password_reset_tokens(tenant_id, token);
```

#### 3.2 Reset Password
**File:** `backend/src/api/store/auth/reset-password/route.ts`

**Endpoint:** `POST /store/auth/reset-password`
```
Request:
{
  "token": "ABC123",
  "email": "customer@example.com",
  "password": "newSecurePassword"
}

Response (200):
{
  "message": "Password reset successfully"
}

Response (400):
{
  "message": "Invalid or expired reset token"
}
```

**Implementation:**
1. Validate reset token exists and hasn't expired
2. Validate email matches token
3. Validate password strength (min 8 chars, complexity)
4. Call MedusaJS AuthModuleService to hash and update password
5. Mark token as used (set used_at)
6. Clear other reset tokens for this user
7. Return 200 success

#### 3.3 Change Password (Authenticated)
**File:** `backend/src/api/store/customers/me/password/route.ts`

**Endpoint:** `PUT /store/customers/me/password`
```
Request:
{
  "current_password": "oldPassword",
  "new_password": "newSecurePassword"
}

Response (200):
{
  "message": "Password changed successfully"
}

Response (401):
{
  "message": "Current password is incorrect"
}
```

**Implementation:**
1. Extract user from JWT
2. Verify current password matches stored hash
3. Validate new password strength
4. Update password using MedusaJS AuthModuleService
5. Return 200 success

---

### Phase 4: Profile Management (Days 4-5)

#### 4.1 Update Customer Profile
**File:** `backend/src/api/store/customers/me/route.ts`

**Endpoint:** `PUT /store/customers/me`
```
Request:
{
  "first_name": "John",
  "last_name": "Doe",
  "phone": "+1234567890",
  "metadata": {
    "preferred_language": "en"
  }
}

Response (200):
{
  "user": {
    "id": "uuid",
    "email": "customer@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "phone": "+1234567890",
    "updated_at": "2026-02-10T10:00:00Z"
  }
}
```

**Implementation:**
1. Extract user from JWT
2. Validate input fields
3. Call TenantAuthService.updateUserWithTenant()
4. Return updated user profile

#### 4.2 Get Customer Addresses
**File:** `backend/src/api/store/customers/me/addresses/route.ts`

**Endpoint:** `GET /store/customers/me/addresses`
```
Response (200):
{
  "addresses": [
    {
      "id": "uuid",
      "customer_id": "uuid",
      "type": "billing|shipping",
      "first_name": "John",
      "last_name": "Doe",
      "address_1": "123 Main St",
      "city": "New York",
      "province": "NY",
      "postal_code": "10001",
      "country": "US",
      "is_default": true
    }
  ]
}
```

**Implementation:**
1. Extract user from JWT
2. Query addresses for this customer
3. Return address list with tenant isolation

#### 4.3 Add/Update Address
**Files:**
- `backend/src/api/store/customers/me/addresses/route.ts` (POST)
- `backend/src/api/store/customers/me/addresses/:id/route.ts` (PUT)

**Endpoints:**
- `POST /store/customers/me/addresses` (Create)
- `PUT /store/customers/me/addresses/:id` (Update)
- `DELETE /store/customers/me/addresses/:id` (Delete)

**Request (POST/PUT):**
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "address_1": "123 Main St",
  "address_2": "Apt 4B",
  "city": "New York",
  "province": "NY",
  "postal_code": "10001",
  "country": "US",
  "is_default": false
}
```

**Database Migration:**
```sql
ALTER TABLE address ADD COLUMN tenant_id uuid NOT NULL DEFAULT 'tenant_id_here';
ALTER TABLE address ADD FOREIGN KEY (tenant_id) REFERENCES tenant(id);
CREATE INDEX idx_address_tenant_customer ON address(tenant_id, customer_id);
```

---

### Phase 5: Admin User Management (Days 5-6)

#### 5.1 List Customers (Admin)
**File:** `backend/src/api/admin/customers/route.ts`

**Endpoint:** `GET /admin/customers?skip=0&take=50&search=john`
```
Response (200):
{
  "customers": [
    {
      "id": "uuid",
      "email": "customer@example.com",
      "first_name": "John",
      "last_name": "Doe",
      "created_at": "2026-02-01T10:00:00Z",
      "total_orders": 5,
      "total_spent": 150.00
    }
  ],
  "total": 100,
  "skip": 0,
  "take": 50
}
```

**Implementation:**
1. Validate admin role (requireRole('admin') middleware)
2. Query users with role="customer" in tenant
3. Support pagination (skip, take)
4. Support search by email or name
5. Return users with order summary stats

#### 5.2 Get Customer Details (Admin)
**File:** `backend/src/api/admin/customers/:id/route.ts`

**Endpoint:** `GET /admin/customers/:id`
```
Response (200):
{
  "customer": {
    "id": "uuid",
    "email": "customer@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "phone": "+1234567890",
    "created_at": "2026-02-01T10:00:00Z",
    "addresses": [...],
    "orders": [...]
  }
}
```

#### 5.3 Update Customer (Admin)
**File:** `backend/src/api/admin/customers/:id/route.ts`

**Endpoint:** `PUT /admin/customers/:id`
```
Request:
{
  "first_name": "Jane",
  "last_name": "Smith",
  "email": "newemail@example.com",
  "phone": "+9876543210"
}
```

#### 5.4 Deactivate/Delete Customer (Admin)
**File:** `backend/src/api/admin/customers/:id/route.ts`

**Endpoint:** `DELETE /admin/customers/:id`
```
Response (200):
{
  "message": "Customer deactivated successfully"
}
```

**Implementation:**
1. Set customer status to inactive/deleted
2. Optionally anonymize personal data
3. Preserve order history for records

---

## Database Changes Required

### New Tables/Migrations

#### Migration: Create password_reset_tokens table
```sql
CREATE TABLE password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  token varchar(255) NOT NULL,
  expires_at timestamp NOT NULL,
  used_at timestamp,
  created_at timestamp DEFAULT now(),
  FOREIGN KEY (tenant_id) REFERENCES tenant(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE,
  UNIQUE(token)
);

CREATE INDEX idx_password_reset_tokens_tenant_token
  ON password_reset_tokens(tenant_id, token);

-- RLS Policy
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY password_reset_tokens_tenant_policy
  ON password_reset_tokens USING (tenant_id = current_setting('app.tenant_id')::uuid);
```

#### Migration: Extend address table for addresses (if not already done)
```sql
ALTER TABLE address ADD COLUMN tenant_id uuid NOT NULL;
ALTER TABLE address ADD FOREIGN KEY (tenant_id) REFERENCES tenant(id) ON DELETE CASCADE;
CREATE INDEX idx_address_tenant_customer ON address(tenant_id, customer_id);
```

---

## Service/Module Updates

### Update TenantAuthService
**File:** `backend/src/modules/tenant-auth/service.ts`

Add methods:
```typescript
async authenticateWithTenant(
  email: string,
  password: string,
  tenantId: string
): Promise<{ user: User; token: string }>

async getUserWithTenant(
  userId: string,
  tenantId: string
): Promise<User>

async updateUserWithTenant(
  userId: string,
  tenantId: string,
  data: Partial<User>
): Promise<User>

async createResetToken(
  userId: string,
  tenantId: string
): Promise<string>

async resetPassword(
  token: string,
  newPassword: string,
  tenantId: string
): Promise<void>
```

---

## API Routes Structure

```
backend/src/api/
├── store/
│   ├── auth/
│   │   ├── register/
│   │   │   └── route.ts ✅ (existing)
│   │   ├── login/
│   │   │   └── route.ts 🆕 (Lot 8)
│   │   ├── logout/
│   │   │   └── route.ts 🆕 (Lot 8)
│   │   ├── me/
│   │   │   └── route.ts 🆕 (Lot 8)
│   │   ├── forgot-password/
│   │   │   └── route.ts 🆕 (Lot 8)
│   │   └── reset-password/
│   │       └── route.ts 🆕 (Lot 8)
│   └── customers/
│       └── me/
│           ├── route.ts 🆕 (Lot 8 - GET/PUT profile)
│           ├── password/
│           │   └── route.ts 🆕 (Lot 8)
│           └── addresses/
│               ├── route.ts 🆕 (Lot 8)
│               └── [id]/
│                   └── route.ts 🆕 (Lot 8)
│
└── admin/
    ├── auth/
    │   ├── register/ ✅ (existing - different from store)
    │   ├── login/
    │   │   └── route.ts 🆕 (Lot 8)
    │   ├── logout/
    │   │   └── route.ts 🆕 (Lot 8)
    │   └── me/
    │       └── route.ts 🆕 (Lot 8)
    └── customers/
        ├── route.ts 🆕 (Lot 8 - list & create)
        └── [id]/
            └── route.ts 🆕 (Lot 8 - get, update, delete)
```

---

## Implementation Order (Recommended)

### Sprint 1 (Days 1-2): Core Login
1. Implement POST /store/auth/login
2. Implement POST /admin/auth/login
3. Implement GET /store/auth/me
4. Implement GET /admin/auth/me
5. Test login flows with existing database

### Sprint 2 (Days 2-3): Logout & Session
6. Implement POST /store/auth/logout
7. Implement POST /admin/auth/logout
8. (Optional) Implement Redis-based token blacklist

### Sprint 3 (Days 3-4): Password Reset
9. Create password_reset_tokens table migration
10. Implement POST /store/auth/forgot-password
11. Implement POST /store/auth/reset-password
12. Implement PUT /store/customers/me/password
13. Integrate email service (Nodemailer/SendGrid for reset emails)

### Sprint 4 (Days 4-5): Profile Management
14. Implement PUT /store/customers/me (update profile)
15. Implement GET /store/customers/me/addresses
16. Implement POST /store/customers/me/addresses (create)
17. Implement PUT/DELETE address endpoints
18. Add address validation (required fields)

### Sprint 5 (Days 5-6): Admin Management
19. Implement GET /admin/customers (list with search/pagination)
20. Implement GET /admin/customers/:id
21. Implement PUT /admin/customers/:id
22. Implement DELETE /admin/customers/:id

---

## Testing Strategy

### Unit Tests
- `TenantAuthService` methods
- Password hashing/verification
- Reset token generation/validation
- Address validation

### Integration Tests
- Full login flow (register → login → get profile → logout)
- Multi-tenant isolation (customer in tenant A can't login as tenant B)
- Password reset flow (request → email → reset → login with new password)
- Profile update preserves email/role
- Admin user management

### API Tests
- Invalid credentials → 401
- Missing required fields → 400
- Expired reset token → 400
- Wrong email for password reset → generic error
- Cross-tenant token usage prevented

---

## Security Considerations

### Authentication
- ✅ JWT tokens are tenant-scoped (tenant_id in payload)
- ✅ Passwords hashed with scrypt-kdf (MedusaJS)
- ✅ No email enumeration on login (generic error)
- ✅ No password returned in API responses
- ⚠️ Add rate limiting on login/reset endpoints (future)

### Data Privacy
- ✅ RLS policies on all tables enforce tenant isolation
- ✅ Password reset tokens expire after 1 hour
- ✅ Used reset tokens marked to prevent reuse
- ⚠️ Add email verification flow (future)

### Session Management
- ✅ JWT tokens with 24-hour expiration
- ⚠️ Implement refresh tokens for better UX (future)
- ⚠️ Optional token blacklist for immediate logout (future)

---

## Dependencies & Libraries

### Existing (Already Available)
- `@medusajs/medusa` - Auth module
- `scrypt-kdf` - Password hashing
- `jsonwebtoken` - JWT handling
- `medusa-react` - Client library (for storefront)

### New Dependencies
- None required for Phase 1-4
- Optional: `nodemailer` or `sendgrid` for password reset emails (Phase 3)

---

## Acceptance Criteria

✅ Customer can register and login
✅ Customer can view their profile
✅ Customer can update their profile
✅ Customer can add/edit/delete addresses
✅ Customer can reset password via email
✅ Admin can list and manage customers
✅ All endpoints properly validate tenant context
✅ JWT tokens are properly scoped to tenant
✅ No cross-tenant access possible
✅ Integration tests pass with 90%+ coverage
✅ API documentation updated for all new endpoints

---

## Effort Estimate
- **Total Duration:** 5-6 days
- **Sprint 1:** 2 days (login + /me endpoints)
- **Sprint 2:** 1 day (logout)
- **Sprint 3:** 1.5 days (password reset)
- **Sprint 4:** 1 day (profile + addresses)
- **Sprint 5:** 0.5 days (admin management)
- **Testing/Fixes:** 0.5 days

