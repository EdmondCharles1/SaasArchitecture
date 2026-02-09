# MonCash Payment Module - API Reference

## Complete API Documentation for Payment Processing

---

## Table of Contents

1. [Admin Payment Credentials API](#admin-payment-credentials-api)
2. [Payment Provider Service](#payment-provider-service)
3. [Tenant Service Extensions](#tenant-service-extensions)
4. [Credential Service](#credential-service)
5. [Webhook Endpoints](#webhook-endpoints)
6. [Error Codes](#error-codes)

---

## Admin Payment Credentials API

### Base URL
```
http://localhost:7001/admin/payment-credentials
```

### GET /moncash
**Check if MonCash is configured for tenant**

**Headers:**
```
X-Tenant-Id: <tenant-uuid>
Content-Type: application/json
```

**Response (200 OK):**
```json
{
  "provider": "moncash",
  "configured": true,
  "tenant_id": "uuid",
  "message": "MonCash is configured for this tenant"
}
```

**Response (400 Bad Request):**
```json
{
  "error": "missing_tenant_id",
  "message": "X-Tenant-Id header is required"
}
```

**Example:**
```bash
curl -X GET http://localhost:7001/admin/payment-credentials/moncash \
  -H "X-Tenant-Id: 11111111-1111-1111-1111-111111111111"
```

---

### POST /moncash
**Save MonCash credentials for tenant**

**Headers:**
```
X-Tenant-Id: <tenant-uuid>
Content-Type: application/json
```

**Request Body:**
```json
{
  "client_id": "your-moncash-client-id",
  "client_secret": "your-moncash-client-secret",
  "environment": "sandbox"
}
```

**Validation:**
- `client_id`: Required, minimum 5 characters
- `client_secret`: Required, minimum 10 characters
- `environment`: Optional, values: "sandbox" | "production"

**Response (200 OK):**
```json
{
  "success": true,
  "provider": "moncash",
  "tenant_id": "uuid",
  "environment": "sandbox",
  "configured_at": "2026-02-08T12:00:00.000Z",
  "message": "MonCash credentials saved successfully"
}
```

**Response (400 Bad Request - Invalid Credentials):**
```json
{
  "error": "invalid_credentials",
  "message": "client_secret must be at least 10 characters"
}
```

**Example:**
```bash
curl -X POST http://localhost:7001/admin/payment-credentials/moncash \
  -H "X-Tenant-Id: 11111111-1111-1111-1111-111111111111" \
  -H "Content-Type: application/json" \
  -d '{
    "client_id": "test-client-id",
    "client_secret": "test-secret-123456",
    "environment": "sandbox"
  }'
```

---

### DELETE /moncash
**Remove MonCash credentials for tenant**

**Headers:**
```
X-Tenant-Id: <tenant-uuid>
```

**Response (200 OK):**
```json
{
  "success": true,
  "provider": "moncash",
  "tenant_id": "uuid",
  "message": "MonCash credentials removed successfully"
}
```

**Example:**
```bash
curl -X DELETE http://localhost:7001/admin/payment-credentials/moncash \
  -H "X-Tenant-Id: 11111111-1111-1111-1111-111111111111"
```

---

## Payment Provider Service

### MonCashProviderService Methods

#### initiatePayment(paymentSessionInput)
**Initiates a new payment transaction**

**Parameters:**
```typescript
{
  amount: number,              // Payment amount
  currency_code: string,       // Currency (HTG, USD, etc)
  reference_id: string,        // Order/payment reference
  description?: string,        // Payment description
  customer_phone?: string,     // Customer phone number
  metadata?: Record<string, any> // Additional data
}
```

**Returns:**
```typescript
{
  id: string,                  // MonCash transaction ID
  reference_id: string,        // Order reference
  data: {
    transactionId: string,
    paymentUrl: string,        // URL for customer to pay
    expiresAt: string,         // Payment expiry time
    ...
  }
}
```

**Throws:** `PaymentProviderError` if credentials not configured

---

#### authorizePayment(paymentSessionData)
**Verifies payment completion**

**Parameters:**
```typescript
{
  id: string,                  // Transaction ID
  ...                          // Other session data
}
```

**Returns:**
```typescript
{
  id: string,
  status: "succeeded",
  data: {
    transactionId: string,
    status: string,
    completedAt: string
  }
}
```

---

#### capturePayment(paymentSessionData)
**Captures authorized payment**

**Parameters:**
```typescript
{
  id: string,                  // Transaction ID
}
```

**Returns:**
```typescript
{
  id: string,
  status: "succeeded",
  data: {
    transactionId: string,
    capturedAt: string
  }
}
```

---

#### refundPayment(paymentSessionData, refundAmount)
**Processes refund**

**Parameters:**
```typescript
paymentSessionData: { id: string, ... }
refundAmount: number           // Amount to refund
```

**Returns:**
```typescript
{
  id: string,
  status: "succeeded",
  data: {
    refundId: string,
    amount: number,
    status: string,
    refundedAt: string
  }
}
```

---

#### cancelPayment(paymentSessionData)
**Cancels pending payment**

**Parameters:**
```typescript
{
  id: string,                  // Transaction ID
}
```

**Returns:**
```typescript
{
  id: string,
  status: "cancelled",
  data: {
    transactionId: string,
    cancelledAt: string
  }
}
```

---

#### getPaymentStatus(paymentSessionData)
**Returns current payment status**

**Returns:** `PaymentSessionStatus`
- `PENDING` - Awaiting payment
- `AUTHORIZED` - Payment confirmed
- `ERROR` - Payment failed
- `REFUNDED` - Payment refunded

---

#### getWebhookActionAndData(query, body, headers)
**Processes webhook from MonCash**

**Headers:**
```
X-MonCash-Signature: <HMAC-SHA256>
Content-Type: application/json
```

**Body:**
```json
{
  "transactionId": "trx-123",
  "status": "completed",
  "amount": 100.00,
  "currency": "HTG",
  "timestamp": "2026-02-08T12:00:00Z"
}
```

**Returns:**
```typescript
{
  action: "authorize" | "failed" | "cancelled" | "refunded",
  data: {
    id: string,
    reference_id: string,
    status: string,
    amount: number,
    ...
  }
}
```

---

## Tenant Service Extensions

### getPaymentConfig(tenantId)
**Retrieve tenant's payment configuration**

**Parameters:**
- `tenantId: string` - Tenant UUID

**Returns:**
```typescript
Record<string, any> | null
```

**Example:**
```typescript
const config = await tenantService.getPaymentConfig(tenantId)
// { moncash_encrypted: { ... }, ... }
```

---

### updatePaymentConfig(tenantId, config)
**Update payment configuration (merges with existing)**

**Parameters:**
- `tenantId: string` - Tenant UUID
- `config: Record<string, any>` - Configuration to merge

**Returns:**
```typescript
Tenant
```

---

### isPaymentProviderEnabled(tenantId, provider)
**Check if payment provider is enabled**

**Parameters:**
- `tenantId: string` - Tenant UUID
- `provider: string` - Provider name (e.g., "moncash")

**Returns:**
```typescript
boolean
```

---

### enablePaymentProvider(tenantId, provider, credentials)
**Enable payment provider for tenant**

**Parameters:**
- `tenantId: string`
- `provider: string`
- `credentials: Record<string, any>`

**Returns:**
```typescript
Tenant
```

---

### disablePaymentProvider(tenantId, provider)
**Disable payment provider for tenant**

**Parameters:**
- `tenantId: string`
- `provider: string`

**Returns:**
```typescript
Tenant
```

---

## Credential Service

### validateMonCashCredentials(credentials)
**Validate credential format**

**Throws:** `Error` if invalid

**Rules:**
- `client_id`: min 5 chars
- `client_secret`: min 10 chars
- `environment`: "sandbox" | "production"

---

### encryptCredentials(credentials)
**Encrypt credentials for storage**

**Returns:**
```typescript
{
  client_id: string,
  client_secret: string,
  environment: string,
  encrypted_at: string,
  encrypted_with_key_version: number
}
```

---

### decryptCredentials(encryptedData)
**Decrypt stored credentials**

**Returns:**
```typescript
{
  client_id: string,
  client_secret: string,
  environment: string
}
```

---

### getMonCashCredentials(tenantPaymentConfig)
**Get decrypted MonCash credentials**

**Returns:**
```typescript
{
  clientId: string,
  clientSecret: string,
  environment: string
} | null
```

---

### isMonCashConfigured(tenantPaymentConfig)
**Check if MonCash is configured**

**Returns:**
```typescript
boolean
```

---

### sanitizeForLogging(credentials)
**Remove secrets for safe logging**

**Returns:**
```typescript
{
  client_id: "abc1...",  // Prefix only
  client_secret: "***",  // Hidden
  environment: string
}
```

---

## Webhook Endpoints

### POST /payment/webhooks/moncash
**Receive MonCash webhook notifications**

**Headers:**
```
X-MonCash-Signature: <HMAC-SHA256>
Content-Type: application/json
```

**Payload:**
```json
{
  "transactionId": "trx-abc123def456",
  "referenceId": "order-789",
  "status": "completed",
  "amount": 100.00,
  "currency": "HTG",
  "timestamp": "2026-02-08T12:00:00Z",
  "metadata": { ... }
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Webhook processed successfully",
  "transactionId": "trx-abc123def456",
  "action": "authorize",
  "timestamp": "2026-02-08T12:00:00.000Z"
}
```

**Response (400 Bad Request):**
```json
{
  "error": "missing_signature",
  "message": "X-MonCash-Signature header is required"
}
```

**Response (401 Unauthorized):**
```json
{
  "error": "invalid_signature",
  "message": "Webhook signature verification failed"
}
```

---

## Error Codes

### Payment Provider Errors

| Code | HTTP | Meaning | Solution |
|------|------|---------|----------|
| `missing_signature` | 400 | Webhook signature header missing | Add X-MonCash-Signature header |
| `invalid_signature` | 401 | Signature verification failed | Verify webhook secret |
| `invalid_payload` | 400 | Webhook payload invalid | Check required fields |
| `configuration_error` | 500 | Provider not configured | Set MONCASH_CLIENT_SECRET env var |
| `internal_error` | 500 | Unexpected error | Check logs |

### Admin API Errors

| Code | HTTP | Meaning | Solution |
|------|------|---------|----------|
| `missing_tenant_id` | 400 | X-Tenant-Id header missing | Add X-Tenant-Id header |
| `invalid_credentials` | 400 | Credential validation failed | Check min length requirements |
| `storage_error` | 500 | Failed to save credentials | Check database connectivity |
| `deletion_error` | 500 | Failed to delete credentials | Check database connectivity |
| `internal_error` | 500 | Unexpected error | Check logs |

### Credential Service Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `Encryption key must be at least 32 characters` | Short key | Set PAYMENT_ENCRYPTION_KEY (32+ chars) |
| `client_id is required` | Missing field | Provide client_id |
| `client_id must be at least 5 characters` | Too short | Use longer client_id |
| `client_secret is required` | Missing field | Provide client_secret |
| `client_secret must be at least 10 characters` | Too short | Use longer client_secret |
| `environment must be either "sandbox" or "production"` | Invalid value | Use valid environment |
| `Invalid encrypted credentials structure` | Corrupted data | Re-save credentials |

---

## Rate Limiting

### Not Currently Implemented

Rate limiting should be added in production. Recommended:
- 100 requests/minute per tenant
- 10 payment initiations/minute per tenant
- 1000 webhook events/hour globally

---

## Versioning

**Current API Version:** 1.0.0

**Compatibility:**
- Breaking changes will increment major version
- New features will increment minor version
- Bug fixes will increment patch version

---

## Deprecation Policy

Deprecated endpoints will:
1. Be marked as deprecated in documentation
2. Continue to work for 12 months
3. Show deprecation warnings in responses
4. Be removed in next major version

---

## Support

For API questions or issues:
1. Check [Troubleshooting Guide](TROUBLESHOOTING.md)
2. Review [Architecture Guide](ARCHITECTURE.md)
3. Check logs: `docker logs tds-backend`
4. Contact support with:
   - Error message
   - Request/response details
   - Tenant ID (sanitized)
   - Timestamp

---

**Last Updated:** 2026-02-08
**Version:** 1.0.0
