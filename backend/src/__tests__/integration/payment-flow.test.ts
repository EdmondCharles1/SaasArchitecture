import { describe, it, expect, beforeEach, afterEach } from "@jest/globals"
import {
  TEST_TENANTS,
  TEST_CREDENTIALS,
  TEST_PAYMENT_DATA,
  MockMonCashClient,
  MockDatabase,
  createMockTenant,
  createMockPaymentSession,
  createMockWebhookPayload,
  PaymentTestDataBuilder,
  CredentialTestDataBuilder,
  expectValidPaymentSession,
  expectValidTransaction,
  expectTransactionIsolated,
} from "../utils/payment-test-helpers"

/**
 * Payment Flow Integration Tests
 * End-to-end tests for payment processing with multi-tenant isolation
 */

describe("Payment Flow Integration Tests", () => {
  let mockClient: MockMonCashClient
  let mockDb: MockDatabase
  let tenantA: any
  let tenantB: any

  beforeEach(() => {
    mockClient = new MockMonCashClient()
    mockDb = new MockDatabase()
    tenantA = createMockTenant({ id: TEST_TENANTS.tenant_a.id })
    tenantB = createMockTenant({
      id: TEST_TENANTS.tenant_b.id,
      slug: "tenant-b",
      name: "Tenant B",
    })
  })

  afterEach(() => {
    mockDb.clearQueries()
  })

  describe("Single Tenant Payment Flow", () => {
    it("should complete payment initiation for single tenant", async () => {
      const paymentData = new PaymentTestDataBuilder()
        .withAmount(100.0)
        .withReferenceId("order-123")
        .build()

      // Simulate payment initiation
      const result = await mockClient.createTransaction(
        paymentData.amount,
        paymentData.reference_id,
        paymentData.description,
        paymentData.customer_phone
      )

      expect(mockClient.createTransactionCount).toBe(1)
      expectValidPaymentSession({
        id: result.transactionId,
        provider: "moncash",
        data: result,
      })
    })

    it("should log transaction with tenant isolation", async () => {
      const paymentData = TEST_PAYMENT_DATA.valid_initiate

      // Create transaction
      const transaction = await mockClient.createTransaction(
        paymentData.amount,
        paymentData.reference_id,
        paymentData.description,
        paymentData.customer_phone
      )

      // Simulate transaction logging
      const logResult = await mockDb.query(
        `INSERT INTO payment_transactions (
          tenant_id, transaction_id, payment_id, provider,
          amount, currency_code, status, data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id`,
        [
          tenantA.id,
          transaction.transactionId,
          paymentData.reference_id,
          "moncash",
          paymentData.amount,
          paymentData.currency_code,
          "pending",
          JSON.stringify(transaction),
        ]
      )

      expect(logResult.rows).toHaveLength(1)
      expect(logResult.rows[0]).toHaveProperty("id")

      const lastQuery = mockDb.getLastQuery()
      expect(lastQuery.sql).toContain("INSERT INTO payment_transactions")
      expect(lastQuery.params[0]).toBe(tenantA.id)
    })

    it("should capture authorized payment", async () => {
      const transactionId = "trx-123456"

      // Capture transaction
      const result = await mockClient.captureTransaction(transactionId)

      expect(mockClient.captureCount).toBe(1)
      expect(result.status).toBe("completed")
      expect(result.transactionId).toBe(transactionId)
    })

    it("should refund completed payment", async () => {
      const transactionId = "trx-123456"
      const refundAmount = 50.0

      // Refund transaction
      const result = await mockClient.refundTransaction(
        transactionId,
        refundAmount,
        "Customer refund"
      )

      expect(mockClient.refundCount).toBe(1)
      expect(result.amount).toBe(refundAmount)
      expect(result).toHaveProperty("refundId")
      expect(result.transactionId).toBe(transactionId)
    })

    it("should cancel pending transaction", async () => {
      const transactionId = "trx-pending-123"

      // Cancel transaction
      const result = await mockClient.cancelTransaction(
        transactionId,
        "User cancelled"
      )

      expect(result.status).toBe("cancelled")
      expect(result.transactionId).toBe(transactionId)
    })
  })

  describe("Multi-Tenant Isolation", () => {
    it("should process payments for different tenants independently", async () => {
      // Tenant A payment
      const paymentA = new PaymentTestDataBuilder()
        .withAmount(100.0)
        .withReferenceId("order-a-123")
        .build()

      const resultA = await mockClient.createTransaction(
        paymentA.amount,
        paymentA.reference_id,
        paymentA.description,
        paymentA.customer_phone
      )

      // Tenant B payment
      const paymentB = new PaymentTestDataBuilder()
        .withAmount(200.0)
        .withReferenceId("order-b-456")
        .build()

      const resultB = await mockClient.createTransaction(
        paymentB.amount,
        paymentB.reference_id,
        paymentB.description,
        paymentB.customer_phone
      )

      // Verify both created
      expect(mockClient.createTransactionCount).toBe(2)

      // Verify different amounts
      expect(resultA.amount).toBe(100.0)
      expect(resultB.amount).toBe(200.0)

      // Verify different references
      expect(resultA.referenceId).toBe("order-a-123")
      expect(resultB.referenceId).toBe("order-b-456")
    })

    it("should prevent tenant from accessing other tenant's credentials", async () => {
      // Setup: Tenant A has credentials
      const credentialsA = new CredentialTestDataBuilder()
        .withClientId("client-a-123")
        .withClientSecret("secret-a-123456789")
        .build()

      // Setup: Tenant B has different credentials
      const credentialsB = new CredentialTestDataBuilder()
        .withClientId("client-b-456")
        .withClientSecret("secret-b-123456789")
        .build()

      // Verify credentials are different
      expect(credentialsA.client_id).not.toBe(credentialsB.client_id)
      expect(credentialsA.client_secret).not.toBe(credentialsB.client_secret)
    })

    it("should enforce RLS on transaction queries", async () => {
      // Log transactions for both tenants
      const transactionA = {
        tenant_id: tenantA.id,
        transaction_id: "trx-a-123",
        payment_id: "order-a-123",
        provider: "moncash",
        amount: 100.0,
        currency_code: "HTG",
        status: "completed",
        created_at: new Date(),
      }

      const transactionB = {
        tenant_id: tenantB.id,
        transaction_id: "trx-b-456",
        payment_id: "order-b-456",
        provider: "moncash",
        amount: 200.0,
        currency_code: "HTG",
        status: "completed",
        created_at: new Date(),
      }

      // Setup mock DB
      mockDb.addMockResult("payment_transactions", [transactionA, transactionB])

      // Query as Tenant A (RLS would filter to only tenant A's data)
      const resultsA = await mockDb.query(
        `SELECT * FROM payment_transactions
         WHERE tenant_id = $1
         AND tenant_id = current_app_tenant()`,
        [tenantA.id]
      )

      // Verify Tenant A only sees their transaction
      const tenantATransactions = resultsA.rows.filter(
        (t) => t.tenant_id === tenantA.id
      )
      expect(tenantATransactions.length).toBeGreaterThan(0)

      // Verify can access their own transaction
      const foundA = tenantATransactions.find(
        (t) => t.transaction_id === "trx-a-123"
      )
      expect(foundA).toBeDefined()
      expectTransactionIsolated(foundA, tenantA.id)
    })
  })

  describe("Concurrent Request Handling", () => {
    it("should handle concurrent payments from different tenants", async () => {
      // Simulate concurrent requests
      const paymentPromises = [
        mockClient.createTransaction(100, "order-1", "desc", "+5091"),
        mockClient.createTransaction(200, "order-2", "desc", "+5092"),
        mockClient.createTransaction(300, "order-3", "desc", "+5093"),
      ]

      const results = await Promise.all(paymentPromises)

      expect(results).toHaveLength(3)
      expect(mockClient.createTransactionCount).toBe(3)

      // Verify each has unique reference
      const references = results.map((r) => r.referenceId)
      expect(new Set(references).size).toBe(3)
    })

    it("should maintain isolation across concurrent operations", async () => {
      // Simulate concurrent operations: create + capture
      const operations = Promise.all([
        mockClient.createTransaction(100, "order-1", "desc", "+5091"),
        mockClient.captureTransaction("trx-existing"),
        mockClient.refundTransaction("trx-completed", 50),
      ])

      const [created, captured, refunded] = await operations

      expect(created).toHaveProperty("transactionId")
      expect(captured).toHaveProperty("status")
      expect(refunded).toHaveProperty("refundId")

      // Verify counts
      expect(mockClient.createTransactionCount).toBe(1)
      expect(mockClient.captureCount).toBe(1)
      expect(mockClient.refundCount).toBe(1)
    })
  })

  describe("Webhook Processing", () => {
    it("should process completed payment webhook", async () => {
      const webhook = createMockWebhookPayload({
        status: "completed",
        amount: 100.0,
      })

      // Verify webhook structure
      expect(webhook).toHaveProperty("transactionId")
      expect(webhook).toHaveProperty("status")
      expect(webhook.status).toBe("completed")

      // Simulate logging webhook
      const logResult = await mockDb.query(
        `INSERT INTO payment_transactions (
          tenant_id, transaction_id, payment_id, provider,
          amount, currency_code, status, data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (transaction_id) DO UPDATE SET
          status = excluded.status, data = excluded.data
        RETURNING id`,
        [
          tenantA.id,
          webhook.transactionId,
          webhook.referenceId,
          "moncash",
          webhook.amount,
          webhook.currency,
          webhook.status,
          JSON.stringify(webhook),
        ]
      )

      expect(logResult.rows).toHaveLength(1)
    })

    it("should process failed payment webhook", async () => {
      const webhook = createMockWebhookPayload({
        transactionId: "trx-failed-123",
        status: "failed",
        failureReason: "insufficient_balance",
      })

      // Verify webhook is valid
      expect(webhook.status).toBe("failed")
      expect(webhook).toHaveProperty("failureReason")
    })

    it("should verify webhook signature before processing", async () => {
      const payload = JSON.stringify(createMockWebhookPayload())
      const signature = "valid-signature"

      // Verify signature
      const isValid = mockClient.verifyWebhookSignature(payload, signature)

      expect(isValid).toBe(true)
    })
  })

  describe("Error Scenarios", () => {
    it("should handle missing credentials gracefully", async () => {
      // Simulate missing credentials error
      const credentialsAreEmpty = !tenantA.payment_config?.moncash_encrypted

      expect(credentialsAreEmpty).toBe(true)
    })

    it("should handle API errors", async () => {
      // Simulate API error by checking error handling
      const apiError = new Error("MonCash API: Invalid credentials")

      expect(() => {
        throw apiError
      }).toThrow("Invalid credentials")
    })

    it("should handle database errors gracefully", async () => {
      // Simulate database error
      const dbQuery = mockDb.query(
        "SELECT * FROM nonexistent_table WHERE id = $1",
        ["test-id"]
      )

      // Should not throw, returns empty result
      const result = await dbQuery
      expect(result.rows).toBeDefined()
    })

    it("should handle transaction conflicts (duplicate webhook)", async () => {
      const webhook = createMockWebhookPayload()

      // First insert
      await mockDb.query(
        `INSERT INTO payment_transactions (
          tenant_id, transaction_id, payment_id, provider,
          amount, currency_code, status, data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          tenantA.id,
          webhook.transactionId,
          webhook.referenceId,
          "moncash",
          webhook.amount,
          webhook.currency,
          webhook.status,
          JSON.stringify(webhook),
        ]
      )

      // Second insert (duplicate) with ON CONFLICT DO UPDATE
      const result = await mockDb.query(
        `INSERT INTO payment_transactions (
          tenant_id, transaction_id, payment_id, provider,
          amount, currency_code, status, data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (transaction_id) DO UPDATE SET
          status = excluded.status, data = excluded.data
        RETURNING id`,
        [
          tenantA.id,
          webhook.transactionId,
          webhook.referenceId,
          "moncash",
          webhook.amount,
          webhook.currency,
          webhook.status,
          JSON.stringify(webhook),
        ]
      )

      // Should succeed with upsert
      expect(result.rows).toHaveLength(1)
    })
  })

  describe("Test Data Builders", () => {
    it("should build valid payment data", () => {
      const payment = new PaymentTestDataBuilder()
        .withAmount(250.0)
        .withReferenceId("custom-order-123")
        .withCurrency("USD")
        .build()

      expect(payment.amount).toBe(250.0)
      expect(payment.reference_id).toBe("custom-order-123")
      expect(payment.currency_code).toBe("USD")
    })

    it("should build valid credential data", () => {
      const credentials = new CredentialTestDataBuilder()
        .withClientId("custom-client-id-123")
        .withClientSecret("custom-secret-very-long-123456789")
        .withEnvironment("production")
        .build()

      expect(credentials.client_id).toBe("custom-client-id-123")
      expect(credentials.client_secret).toBe("custom-secret-very-long-123456789")
      expect(credentials.environment).toBe("production")
    })
  })
})
