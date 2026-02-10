export function getTenantId(): string {
  // In production, resolve from subdomain via environment
  // For now, use environment variable
  return process.env.NEXT_PUBLIC_TENANT_ID || ""
}

export function getTenantFromHostname(hostname: string): string {
  // Extract subdomain: shop1.tds.com → shop1
  const parts = hostname.split(".")
  if (parts.length > 2) {
    return parts[0]
  }
  return "default"
}
