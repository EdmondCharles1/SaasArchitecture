-- ============================================
-- Phase 1: Enable pgcrypto Extension
-- ============================================

-- Create the pgcrypto extension for encryption/decryption
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Grant usage to medusa role
GRANT USAGE ON SCHEMA public TO medusa;

-- Test pgcrypto is available
-- SELECT pgp_sym_encrypt('test', 'encryption_key')::TEXT;
