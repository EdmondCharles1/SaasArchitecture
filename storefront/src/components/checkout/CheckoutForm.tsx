"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import type { Cart } from "@/types"

interface CheckoutFormProps {
  cart: Cart
}

export function CheckoutForm({ cart }: CheckoutFormProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const formData = new FormData(e.currentTarget)

    try {
      // Call the checkout API route
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cart_id: cart.id,
          customer: {
            name: formData.get("name") as string,
            email: formData.get("email") as string,
            phone: formData.get("phone") as string,
          },
        }),
      })

      if (!response.ok) {
        throw new Error("Erreur lors de la création de la commande")
      }

      const data = await response.json()

      // If payment URL is provided, redirect to MonCash
      if (data.payment_url) {
        window.location.href = data.payment_url
      } else if (data.order?.id) {
        // Otherwise go to success page
        router.push(`/checkout/success?order_id=${data.order.id}`)
      } else {
        throw new Error("Réponse invalide du serveur")
      }
    } catch (err) {
      console.error("Checkout failed:", err)
      setError(
        err instanceof Error
          ? err.message
          : "Erreur lors du paiement. Veuillez réessayer."
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-800">
          <p className="font-semibold mb-1">Erreur</p>
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* Customer Information */}
      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-4">
          Informations personnelles
        </h2>

        <div className="space-y-4">
          {/* Name */}
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-gray-900 mb-2">
              Nom complet
            </label>
            <input
              type="text"
              id="name"
              name="name"
              required
              disabled={loading}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500 disabled:opacity-50"
              placeholder="Jean Dupont"
            />
          </div>

          {/* Email */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-900 mb-2">
              Adresse email
            </label>
            <input
              type="email"
              id="email"
              name="email"
              required
              disabled={loading}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500 disabled:opacity-50"
              placeholder="jean@example.com"
            />
          </div>

          {/* Phone */}
          <div>
            <label htmlFor="phone" className="block text-sm font-medium text-gray-900 mb-2">
              Numéro de téléphone
            </label>
            <input
              type="tel"
              id="phone"
              name="phone"
              required
              disabled={loading}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500 disabled:opacity-50"
              placeholder="+509 XXXX XXXX"
            />
          </div>
        </div>
      </div>

      {/* Terms and Conditions */}
      <div className="space-y-4">
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="terms"
            required
            disabled={loading}
            className="mt-1 rounded border-gray-300"
          />
          <span className="text-sm text-gray-700">
            J'accepte les{" "}
            <a href="#" className="text-blue-600 hover:underline">
              conditions d'utilisation
            </a>{" "}
            et la{" "}
            <a href="#" className="text-blue-600 hover:underline">
              politique de confidentialité
            </a>
          </span>
        </label>

        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="newsletter"
            disabled={loading}
            className="mt-1 rounded border-gray-300"
          />
          <span className="text-sm text-gray-700">
            Je souhaite recevoir les offres spéciales et nouveautés de TDS
          </span>
        </label>
      </div>

      {/* Submit Button */}
      <button
        type="submit"
        disabled={loading}
        className="w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition-colors font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
      >
        {loading && <Loader2 className="w-5 h-5 animate-spin" />}
        {loading ? "Traitement en cours..." : "Payer avec MonCash"}
      </button>

      <p className="text-xs text-gray-600 text-center">
        Votre paiement est sécurisé. Les données ne seront jamais partagées.
      </p>
    </form>
  )
}
