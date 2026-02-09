import { describe, it, expect, beforeEach } from "@jest/globals"
import { CredentialService } from "../credential-service"

/**
 * Credential Service Unit Tests
 * Tests for encryption, decryption, and validation
 */

describe("CredentialService", () => {
  let credentialService: CredentialService
  const validEncryptionKey = "this-is-a-valid-encryption-key-32-chars!"
  const invalidEncryptionKey = "too-short"

  beforeEach(() => {
    credentialService = new CredentialService(validEncryptionKey)
  })

  describe("Constructor", () => {
    it("should create instance with valid encryption key", () => {
      expect(credentialService).toBeDefined()
    })

    it("should throw error if encryption key is too short", () => {
      expect(() => {
        new CredentialService(invalidEncryptionKey)
      }).toThrow("Encryption key must be at least 32 characters")
    })

    it("should throw error if encryption key is empty", () => {
      expect(() => {
        new CredentialService("")
      }).toThrow("Encryption key must be at least 32 characters")
    })
  })

  describe("validateMonCashCredentials", () => {
    it("should validate correct credentials", () => {
      const credentials = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "sandbox",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(credentials)
      }).not.toThrow()
    })

    it("should throw error if client_id is missing", () => {
      const credentials = {
        client_secret: "test-secret-123456",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(credentials)
      }).toThrow("client_id is required")
    })

    it("should throw error if client_id is too short", () => {
      const credentials = {
        client_id: "abc",
        client_secret: "test-secret-123456",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(credentials)
      }).toThrow("client_id must be at least 5 characters")
    })

    it("should throw error if client_secret is missing", () => {
      const credentials = {
        client_id: "test-client-id",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(credentials)
      }).toThrow("client_secret is required")
    })

    it("should throw error if client_secret is too short", () => {
      const credentials = {
        client_id: "test-client-id",
        client_secret: "short",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(credentials)
      }).toThrow("client_secret must be at least 10 characters")
    })

    it("should throw error if environment is invalid", () => {
      const credentials = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "invalid-env",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(credentials)
      }).toThrow('environment must be either "sandbox" or "production"')
    })

    it("should allow valid environment values", () => {
      const sandboxCreds = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "sandbox",
      }

      const productionCreds = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "production",
      }

      expect(() => {
        credentialService.validateMonCashCredentials(sandboxCreds)
      }).not.toThrow()

      expect(() => {
        credentialService.validateMonCashCredentials(productionCreds)
      }).not.toThrow()
    })
  })

  describe("encryptCredentials", () => {
    it("should encrypt valid credentials", () => {
      const credentials = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "sandbox",
      }

      const encrypted = credentialService.encryptCredentials(credentials)

      expect(encrypted).toBeDefined()
      expect(encrypted.client_id).toBe(credentials.client_id)
      expect(encrypted.client_secret).toBe(credentials.client_secret)
      expect(encrypted.environment).toBe(credentials.environment)
      expect(encrypted.encrypted_at).toBeDefined()
      expect(encrypted.encrypted_with_key_version).toBe(1)
    })

    it("should throw error if credentials are missing client_id", () => {
      const credentials = {
        client_secret: "test-secret-123456",
      }

      expect(() => {
        credentialService.encryptCredentials(credentials)
      }).toThrow("client_id and client_secret are required")
    })

    it("should throw error if credentials are missing client_secret", () => {
      const credentials = {
        client_id: "test-client-id",
      }

      expect(() => {
        credentialService.encryptCredentials(credentials)
      }).toThrow("client_id and client_secret are required")
    })

    it("should set default environment if not provided", () => {
      const credentials = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
      }

      const encrypted = credentialService.encryptCredentials(credentials)

      expect(encrypted.environment).toBe("sandbox")
    })
  })

  describe("decryptCredentials", () => {
    it("should decrypt encrypted credentials", () => {
      const original = {
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "sandbox",
      }

      const encrypted = credentialService.encryptCredentials(original)
      const decrypted = credentialService.decryptCredentials(encrypted)

      expect(decrypted.client_id).toBe(original.client_id)
      expect(decrypted.client_secret).toBe(original.client_secret)
      expect(decrypted.environment).toBe(original.environment)
    })

    it("should throw error if encrypted data is invalid", () => {
      const invalidEncrypted = {
        invalid: "data",
      }

      expect(() => {
        credentialService.decryptCredentials(invalidEncrypted)
      }).toThrow("Invalid encrypted credentials structure")
    })

    it("should throw error if client_id is missing", () => {
      const invalidEncrypted = {
        client_secret: "test-secret",
      }

      expect(() => {
        credentialService.decryptCredentials(invalidEncrypted)
      }).toThrow("Invalid encrypted credentials structure")
    })

    it("should throw error if client_secret is missing", () => {
      const invalidEncrypted = {
        client_id: "test-id",
      }

      expect(() => {
        credentialService.decryptCredentials(invalidEncrypted)
      }).toThrow("Invalid encrypted credentials structure")
    })
  })

  describe("getMonCashCredentials", () => {
    it("should return null if payment config is null", () => {
      const result = credentialService.getMonCashCredentials(null)

      expect(result).toBeNull()
    })

    it("should return null if moncash_encrypted is missing", () => {
      const paymentConfig = {
        other_provider: { /* ... */ },
      }

      const result = credentialService.getMonCashCredentials(paymentConfig)

      expect(result).toBeNull()
    })

    it("should return decrypted credentials if available", () => {
      const encrypted = credentialService.encryptCredentials({
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
        environment: "sandbox",
      })

      const paymentConfig = {
        moncash_encrypted: encrypted,
      }

      const result = credentialService.getMonCashCredentials(paymentConfig)

      expect(result).toBeDefined()
      expect(result?.clientId).toBe("test-client-id")
      expect(result?.clientSecret).toBe("test-secret-123456")
      expect(result?.environment).toBe("sandbox")
    })
  })

  describe("isMonCashConfigured", () => {
    it("should return false if payment config is null", () => {
      const result = credentialService.isMonCashConfigured(null)

      expect(result).toBe(false)
    })

    it("should return false if moncash_encrypted is missing", () => {
      const paymentConfig = {
        other_provider: { /* ... */ },
      }

      const result = credentialService.isMonCashConfigured(paymentConfig)

      expect(result).toBe(false)
    })

    it("should return true if credentials are configured", () => {
      const encrypted = credentialService.encryptCredentials({
        client_id: "test-client-id",
        client_secret: "test-secret-123456",
      })

      const paymentConfig = {
        moncash_encrypted: encrypted,
      }

      const result = credentialService.isMonCashConfigured(paymentConfig)

      expect(result).toBe(true)
    })

    it("should return false if client_id is missing from encrypted data", () => {
      const paymentConfig = {
        moncash_encrypted: {
          client_secret: "test-secret",
        },
      }

      const result = credentialService.isMonCashConfigured(paymentConfig)

      expect(result).toBe(false)
    })
  })

  describe("sanitizeForLogging", () => {
    it("should hide client_secret", () => {
      const credentials = {
        client_id: "test-client-id-12345",
        client_secret: "very-secret-key-123456789",
        environment: "sandbox",
      }

      const sanitized = credentialService.sanitizeForLogging(credentials)

      expect(sanitized.client_secret).toBe("***")
    })

    it("should show client_id prefix", () => {
      const credentials = {
        client_id: "test-client-id-12345",
        client_secret: "very-secret-key-123456789",
      }

      const sanitized = credentialService.sanitizeForLogging(credentials)

      expect(sanitized.client_id).toContain("test")
      expect(sanitized.client_id).not.toBe("test-client-id-12345")
      expect(sanitized.client_id).toContain("...")
    })

    it("should preserve environment", () => {
      const credentials = {
        client_id: "test-id",
        client_secret: "secret",
        environment: "production",
      }

      const sanitized = credentialService.sanitizeForLogging(credentials)

      expect(sanitized.environment).toBe("production")
    })

    it("should handle missing credentials", () => {
      const credentials = {
        environment: "sandbox",
      }

      const sanitized = credentialService.sanitizeForLogging(credentials)

      expect(sanitized.client_id).toBe("***")
      expect(sanitized.client_secret).toBe("***")
      expect(sanitized.environment).toBe("sandbox")
    })
  })

  describe("Round-trip encryption/decryption", () => {
    it("should encrypt and decrypt to original values", () => {
      const original = {
        client_id: "my-client-id-123",
        client_secret: "my-secret-key-very-long-string-here-123456",
        environment: "sandbox",
      }

      const encrypted = credentialService.encryptCredentials(original)
      const decrypted = credentialService.decryptCredentials(encrypted)

      expect(decrypted.client_id).toBe(original.client_id)
      expect(decrypted.client_secret).toBe(original.client_secret)
      expect(decrypted.environment).toBe(original.environment)
    })

    it("should handle multiple round-trips", () => {
      const original = {
        client_id: "test-id",
        client_secret: "test-secret-123456",
      }

      let encrypted = credentialService.encryptCredentials(original)
      let decrypted = credentialService.decryptCredentials(encrypted)

      // Round 2
      encrypted = credentialService.encryptCredentials(decrypted)
      decrypted = credentialService.decryptCredentials(encrypted)

      expect(decrypted.client_id).toBe(original.client_id)
      expect(decrypted.client_secret).toBe(original.client_secret)
    })
  })
})
