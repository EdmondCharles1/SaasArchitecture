"use client"

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
} from "react"
import { login, register, logout, getMe } from "./api/auth"

export interface User {
  id: string
  email: string
  role: string
  metadata?: {
    first_name?: string
    last_name?: string
    phone?: string
  }
}

export interface AuthContextType {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  error: string | null
  login: (email: string, password: string) => Promise<void>
  register: (
    email: string,
    password: string,
    firstName?: string,
    lastName?: string
  ) => Promise<void>
  logout: () => Promise<void>
  clearError: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Check authentication on mount
  useEffect(() => {
    checkAuth()
  }, [])

  const checkAuth = useCallback(async () => {
    try {
      setIsLoading(true)
      const response = await getMe()
      if (response.user) {
        setUser(response.user)
        setError(null)
      }
    } catch (err) {
      // Not authenticated
      setUser(null)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      try {
        setIsLoading(true)
        setError(null)
        const response = await login({ email, password })

        if (response.user) {
          setUser(response.user)

          // Store token if provided
          if (response.token) {
            // Token is stored as httpOnly cookie by server
            // No client-side storage needed
          }
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Login failed. Please try again."
        setError(message)
        throw err
      } finally {
        setIsLoading(false)
      }
    },
    []
  )

  const handleRegister = useCallback(
    async (
      email: string,
      password: string,
      firstName?: string,
      lastName?: string
    ) => {
      try {
        setIsLoading(true)
        setError(null)
        const response = await register({
          email,
          password,
          first_name: firstName,
          last_name: lastName,
        })

        if (response.user) {
          setUser(response.user)
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Registration failed. Please try again."
        setError(message)
        throw err
      } finally {
        setIsLoading(false)
      }
    },
    []
  )

  const handleLogout = useCallback(async () => {
    try {
      setIsLoading(true)
      await logout()
      setUser(null)
      setError(null)
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Logout failed. Please try again."
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    error,
    login: handleLogin,
    register: handleRegister,
    logout: handleLogout,
    clearError,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
