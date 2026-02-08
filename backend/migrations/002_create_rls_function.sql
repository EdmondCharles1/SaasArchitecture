-- ============================================
-- Phase 3: Create RLS Function
-- ============================================

-- Create the current_app_tenant() function
-- This function retrieves the current tenant from the session
CREATE OR REPLACE FUNCTION current_app_tenant()
RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant', TRUE), '')::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to the medusa role
GRANT EXECUTE ON FUNCTION current_app_tenant() TO medusa;

-- Test the function (should return NULL initially)
-- SELECT current_app_tenant();
