import { fetchAPI } from "./client"

export interface AuthResponse {
  success: boolean
  user: {
    id: string
    email: string
    role: string
    metadata?: {
      first_name?: string
      last_name?: string
      phone?: string
    }
  }
  token?: string
}

export interface LoginRequest {
  email: string
  password: string
}

export interface RegisterRequest {
  email: string
  password: string
  first_name?: string
  last_name?: string
}

export interface ForgotPasswordRequest {
  email: string
}

export interface ResetPasswordRequest {
  token: string
  password: string
}

/**
 * Login with email and password
 */
export async function login(credentials: LoginRequest): Promise<AuthResponse> {
  const data = await fetchAPI<AuthResponse>("/store/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  })
  return data
}

/**
 * Register new customer account
 */
export async function register(
  credentials: RegisterRequest
): Promise<AuthResponse> {
  const data = await fetchAPI<AuthResponse>("/store/auth/register", {
    method: "POST",
    body: JSON.stringify(credentials),
  })
  return data
}

/**
 * Get current authenticated user profile
 */
export async function getMe(): Promise<AuthResponse> {
  const data = await fetchAPI<AuthResponse>("/store/auth/me")
  return data
}

/**
 * Request password reset token
 */
export async function forgotPassword(
  request: ForgotPasswordRequest
): Promise<{ success: boolean; message: string }> {
  const data = await fetchAPI<{ success: boolean; message: string }>(
    "/store/auth/forgot-password",
    {
      method: "POST",
      body: JSON.stringify(request),
    }
  )
  return data
}

/**
 * Reset password with token
 */
export async function resetPassword(
  request: ResetPasswordRequest
): Promise<{ success: boolean; message: string }> {
  const data = await fetchAPI<{ success: boolean; message: string }>(
    "/store/auth/reset-password",
    {
      method: "POST",
      body: JSON.stringify(request),
    }
  )
  return data
}

/**
 * Logout (clears token on client side)
 */
export async function logout(): Promise<void> {
  // For stateless JWT, logout is just a client-side operation
  // Clear token from cookies via API call for audit log
  try {
    await fetchAPI("/store/auth/logout", {
      method: "POST",
    })
  } catch (error) {
    console.warn("Logout API call failed, continuing with client-side logout")
  }
}

/**
 * Change password for authenticated user
 */
export async function changePassword(request: {
  current_password: string
  new_password: string
}): Promise<{ success: boolean; message: string }> {
  const data = await fetchAPI<{ success: boolean; message: string }>(
    "/store/customers/me/password",
    {
      method: "PUT",
      body: JSON.stringify(request),
    }
  )
  return data
}
