/**
 * Payment Testing Utilities
 * Fixtures, mocks, and helper functions for payment tests
 */

/**
 * Test Fixtures
 */

export const TEST_TENANTS = {
  tenant_a: {
    id: "11111111-1111-1111-1111-111111111111",
    slug: "tenant-a",
    name: "Tenant A",
    email: "tenant-a@example.com",
    payment_config: null,
  },
  tenant_b: {
    id: "22222222-2222-2222-2222-222222222222",
    slug: "tenant-b",
    name: "Tenant B",
    email: "tenant-b@example.com",
    payment_config: null,
  },
}

export const TEST_CREDENTIALS = {
  valid: {
    client_id: "test-client-id-12345",
    client_secret: "test-client-secret-123456789",
    environment: "sandbox",
  },
  valid_production: {
    client_id: "prod-client-id-12345",
    client_secret: "prod-client-secret-123456789",
    environment: "production",
  },
  invalid_short_client_id: {
    client_id: "abc",
    client_secret: "test-client-secret-123456789",
  },
  invalid_short_secret: {
    client_id: "test-client-id-12345",
    client_secret: "short",
  },
}

export const TEST_PAYMENT_DATA = {
  valid_initiate: {
    amount: 100.0,
    currency_code: "HTG",
    reference_id: "order-123",
    description: "Test payment",
    customer_phone: "+50912345678",
  },
  large_amount: {
    amount: 99999.99,
    currency_code: "HTG",
    reference_id: "order-large",
  },
  small_amount: {
    amount: 0.01,
    currency_code: "HTG",
    reference_id: "order-small",
  },
}

export const TEST_MONCASH_RESPONSES = {
  transaction_created: {
    transactionId: "trx-abc123def456",
    referenceId: "order-123",
    status: "pending",
    amount: 100.0,
    currency: "HTG",
    createdAt: "2026-02-08T12:00:00Z",
    expiresAt: "2026-02-08T13:00:00Z",
    paymentUrl: "https://moncash.io/pay/trx-abc123def456",
  },
  transaction_completed: {
    transactionId: "trx-abc123def456",
    referenceId: "order-123",
    status: "completed",
    amount: 100.0,
    currency: "HTG",
    completedAt: "2026-02-08T12:15:00Z",
  },
  transaction_failed: {
    transactionId: "trx-failed123",
    referenceId: "order-456",
    status: "failed",
    amount: 50.0,
    currency: "HTG",
    failureReason: "insufficient_balance",
  },
}

export const TEST_WEBHOOKS = {
  completed_payment: {
    transactionId: "trx-abc123def456",
    referenceId: "order-123",
    status: "completed",
    amount: 100.0,
    currency: "HTG",
    timestamp: "2026-02-08T12:15:00Z",
  },
  failed_payment: {
    transactionId: "trx-failed123",
    referenceId: "order-456",
    status: "failed",
    amount: 50.0,
    currency: "HTG",
    timestamp: "2026-02-08T12:20:00Z",
    failureReason: "insufficient_balance",
  },
}

/**
 * Mock Functions
 */

export class MockMonCashClient {
  createTransactionCount = 0
  getStatusCount = 0
  captureCount = 0
  refundCount = 0

  async getAccessToken(): Promise<string> {
    return "mock-access-token"
  }

  async createTransaction(
    amount: number,
    referenceId: string,
    description: string,
    customerPhoneNumber: string,
    metadata?: Record<string, any>
  ) {
    this.createTransactionCount++
    return {
      ...TEST_MONCASH_RESPONSES.transaction_created,
      amount,
      referenceId,
    }
  }

  async getTransactionStatus(transactionId: string) {
    this.getStatusCount++
    return TEST_MONCASH_RESPONSES.transaction_completed
  }

  async captureTransaction(transactionId: string) {
    this.captureCount++
    return TEST_MONCASH_RESPONSES.transaction_completed
  }

  async refundTransaction(
    transactionId: string,
    amount?: number,
    reason?: string
  ) {
    this.refundCount++
    return {
      refundId: "refund-123",
      transactionId,
      amount: amount || 100.0,
      status: "pending",
      createdAt: new Date().toISOString(),
    }
  }

  async cancelTransaction(transactionId: string, reason?: string) {
    return {
      transactionId,
      status: "cancelled",
    }
  }

  verifyWebhookSignature(payload: string, signature: string): boolean {
    // Mock: always return true for testing
    return true
  }
}

/**
 * Helper Functions
 */

export function createMockTenant(overrides?: Record<string, any>) {
  return {
    ...TEST_TENANTS.tenant_a,
    ...overrides,
  }
}

export function createMockPaymentSession(overrides?: Record<string, any>) {
  return {
    id: "ps-123456789",
    tenant_id: TEST_TENANTS.tenant_a.id,
    provider: "moncash",
    ...TEST_PAYMENT_DATA.valid_initiate,
    ...overrides,
  }
}

export function createMockWebhookPayload(overrides?: Record<string, any>) {
  return {
    ...TEST_WEBHOOKS.completed_payment,
    ...overrides,
  }
}

/**
 * Assertion Helpers
 */

export function expectValidPaymentSession(session: Record<string, any>) {
  expect(session).toHaveProperty("id")
  expect(session).toHaveProperty("tenant_id")
  expect(session).toHaveProperty("provider")
  expect(session).toHaveProperty("data")
  expect(session.provider).toBe("moncash")
}

export function expectValidTransaction(transaction: Record<string, any>) {
  expect(transaction).toHaveProperty("id")
  expect(transaction).toHaveProperty("tenant_id")
  expect(transaction).toHaveProperty("transaction_id")
  expect(transaction).toHaveProperty("status")
  expect(transaction).toHaveProperty("amount")
  expect(transaction).toHaveProperty("currency_code")
  expect(transaction).toHaveProperty("created_at")
}

export function expectTransactionIsolated(
  transaction: Record<string, any>,
  expectedTenantId: string
) {
  expect(transaction.tenant_id).toBe(expectedTenantId)
}

export function expectCredentialsSanitized(
  sanitized: Record<string, any>
) {
  expect(sanitized.client_secret).toBe("***")
  expect(sanitized.client_id).toContain("...")
  expect(sanitized.client_id).not.toContain("test-client-id")
}

/**
 * Database Mock Functions
 */

export class MockDatabase {
  queries: Array<{ sql: string; params: any[] }> = []
  results: Map<string, any[]> = new Map()

  async query(sql: string, params?: any[]): Promise<{ rows: any[] }> {
    this.queries.push({ sql, params: params || [] })

    // Return mock result based on query
    if (sql.includes("INSERT INTO payment_transactions")) {
      return {
        rows: [{ id: "transaction-uuid-123" }],
      }
    }

    if (sql.includes("SELECT") && sql.includes("payment_transactions")) {
      return {
        rows: this.results.get("payment_transactions") || [],
      }
    }

    return { rows: [] }
  }

  addMockResult(table: string, rows: any[]) {
    this.results.set(table, rows)
  }

  getLastQuery() {
    return this.queries[this.queries.length - 1]
  }

  clearQueries() {
    this.queries = []
  }
}

/**
 * Async LocalStorage Mock
 */

export class MockAsyncLocalStorage {
  private data: Map<any, any> = new Map()

  getStore(): any {
    return {
      tenantId: "11111111-1111-1111-1111-111111111111",
      tenantSlug: "tenant-a",
      tenantName: "Tenant A",
    }
  }

  run<T>(store: any, callback: () => T): T {
    return callback()
  }
}

/**
 * Test Data Builders
 */

export class PaymentTestDataBuilder {
  private data: Record<string, any> = {
    ...TEST_PAYMENT_DATA.valid_initiate,
  }

  withAmount(amount: number): this {
    this.data.amount = amount
    return this
  }

  withReferenceId(referenceId: string): this {
    this.data.reference_id = referenceId
    return this
  }

  withCurrency(currency: string): this {
    this.data.currency_code = currency
    return this
  }

  withCustomerPhone(phone: string): this {
    this.data.customer_phone = phone
    return this
  }

  build(): Record<string, any> {
    return this.data
  }
}

export class CredentialTestDataBuilder {
  private data: Record<string, any> = {
    ...TEST_CREDENTIALS.valid,
  }

  withClientId(id: string): this {
    this.data.client_id = id
    return this
  }

  withClientSecret(secret: string): this {
    this.data.client_secret = secret
    return this
  }

  withEnvironment(env: string): this {
    this.data.environment = env
    return this
  }

  build(): Record<string, any> {
    return this.data
  }
}

/**
 * Cleanup Helpers
 */

export async function cleanupTestDatabase(db: any) {
  if (db.clearQueries) {
    db.clearQueries()
  }
}

export function resetMocks(mocks: any[]) {
  mocks.forEach((mock) => {
    if (mock.mockReset) {
      mock.mockReset()
    } else if (mock.reset) {
      mock.reset()
    }
  })
}

/**
 * Time Helpers for Testing
 */

export function getFixedTimestamp(): string {
  return "2026-02-08T12:00:00Z"
}

export function getFutureTimestamp(minutesFromNow: number = 60): string {
  const date = new Date()
  date.setMinutes(date.getMinutes() + minutesFromNow)
  return date.toISOString()
}

/**
 * Assertion Messages
 */

export const ASSERTION_MESSAGES = {
  credentialsMissing: "Credentials should be defined",
  credentialsInvalid: "Credentials should be valid",
  tenantIdMismatch: "Tenant ID should match",
  transactionNotCreated: "Transaction should be created",
  isolationBreach: "Should not access other tenant's data",
  signatureInvalid: "Signature should be valid",
}
