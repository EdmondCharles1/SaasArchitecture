const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:7001"
const TENANT_ID = process.env.NEXT_PUBLIC_TENANT_ID || ""

export interface FetchOptions extends RequestInit {
  headers?: Record<string, string>
  sessionId?: string
}

/**
 * Base fetch function for API calls
 * Used by server-side functions
 */
export async function fetchAPI<T>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> {
  const { sessionId, ...fetchOptions } = options

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-tenant-id": TENANT_ID,
  }

  if (sessionId) {
    headers["x-session-id"] = sessionId
  }

  if (fetchOptions.headers) {
    Object.assign(headers, fetchOptions.headers)
  }

  const url = `${API_URL}${endpoint}`

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers,
      next: {
        revalidate: options.next?.revalidate || false,
      },
    })

    if (!response.ok) {
      const errorData = await response.text()
      throw new Error(
        `API Error ${response.status}: ${errorData || response.statusText}`
      )
    }

    const data = await response.json()
    return data as T
  } catch (error) {
    console.error(`[API] Error calling ${endpoint}:`, error)
    throw error
  }
}
