"use client"

import { ShoppingCart, User, LogOut } from "lucide-react"
import Link from "next/link"
import { useAuth } from "@/lib/auth-context"
import { useRouter } from "next/navigation"
import { useState } from "react"

export function Header() {
  const { user, isAuthenticated, logout, isLoading } = useAuth()
  const router = useRouter()
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)

  const handleLogout = async () => {
    try {
      await logout()
      setIsDropdownOpen(false)
      router.push("/")
    } catch (error) {
      console.error("Logout failed:", error)
    }
  }

  const displayName = user?.metadata?.first_name
    ? `${user.metadata.first_name}${user.metadata.last_name ? " " + user.metadata.last_name : ""}`
    : user?.email?.split("@")[0] || "Profil"

  return (
    <header className="bg-white border-b border-gray-200">
      <div className="container mx-auto px-4 py-4 flex items-center justify-between">
        <Link href="/" className="font-bold text-2xl text-blue-600">
          TDS
        </Link>

        <nav className="flex items-center gap-6">
          <Link
            href="/"
            className="text-gray-700 hover:text-blue-600 transition-colors"
          >
            Catalogue
          </Link>

          {isAuthenticated && (
            <Link
              href="/orders"
              className="text-gray-700 hover:text-blue-600 transition-colors"
            >
              Commandes
            </Link>
          )}

          <Link
            href="/cart"
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
          >
            <ShoppingCart className="w-5 h-5" />
            Panier
          </Link>

          {/* Auth Section */}
          {isLoading ? (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-gray-200 rounded-full animate-pulse" />
            </div>
          ) : isAuthenticated && user ? (
            <div className="relative">
              <button
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                className="flex items-center gap-2 text-gray-700 hover:text-blue-600 transition-colors"
              >
                <User className="w-5 h-5" />
                <span className="text-sm font-medium">{displayName}</span>
              </button>

              {isDropdownOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-50">
                  <Link
                    href="/profile"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100 first:rounded-t-lg"
                  >
                    Mon profil
                  </Link>
                  <Link
                    href="/addresses"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100"
                  >
                    Mes adresses
                  </Link>
                  <Link
                    href="/security"
                    className="block px-4 py-2 text-gray-700 hover:bg-gray-100"
                  >
                    Sécurité
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-red-600 hover:bg-gray-100 flex items-center gap-2 last:rounded-b-lg"
                  >
                    <LogOut className="w-4 h-4" />
                    Déconnexion
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="text-gray-700 hover:text-blue-600 transition-colors font-medium"
              >
                Connexion
              </Link>
              <Link
                href="/register"
                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors font-medium"
              >
                S'inscrire
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  )
}
