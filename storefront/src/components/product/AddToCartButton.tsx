"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { addToCart } from "@/lib/api/cart"
import { Loader2 } from "lucide-react"

interface AddToCartButtonProps {
  productId: string
  isInStock: boolean
}

export function AddToCartButton({ productId, isInStock }: AddToCartButtonProps) {
  const [quantity, setQuantity] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const handleAddToCart = async () => {
    if (!isInStock) return

    setLoading(true)
    setError(null)

    try {
      await addToCart(productId, quantity)
      // Redirect to cart after successful add
      router.push("/cart")
    } catch (err) {
      console.error("Failed to add to cart:", err)
      setError("Erreur lors de l'ajout au panier. Veuillez réessayer.")
    } finally {
      setLoading(false)
    }
  }

  const handleQuantityChange = (newQuantity: number) => {
    if (newQuantity >= 1) {
      setQuantity(newQuantity)
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-800">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-900 mb-2">
          Quantité
        </label>
        <div className="flex items-center gap-4">
          <button
            onClick={() => handleQuantityChange(quantity - 1)}
            disabled={loading || quantity <= 1}
            className="p-2 border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50"
          >
            −
          </button>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => handleQuantityChange(parseInt(e.target.value) || 1)}
            disabled={loading}
            className="w-20 px-3 py-2 border border-gray-300 rounded-lg text-center disabled:opacity-50"
          />
          <button
            onClick={() => handleQuantityChange(quantity + 1)}
            disabled={loading}
            className="p-2 border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50"
          >
            +
          </button>
        </div>
      </div>

      <button
        onClick={handleAddToCart}
        disabled={loading || !isInStock}
        className={`w-full py-3 rounded-lg font-semibold text-white transition-colors flex items-center justify-center gap-2 ${
          isInStock
            ? "bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
            : "bg-gray-400 cursor-not-allowed"
        }`}
      >
        {loading && <Loader2 className="w-5 h-5 animate-spin" />}
        {loading
          ? "Ajout en cours..."
          : isInStock
            ? "Ajouter au panier"
            : "Rupture de stock"}
      </button>
    </div>
  )
}
