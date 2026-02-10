"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { updateCartItem, removeCartItem } from "@/lib/api/cart"
import { Trash2, Loader2 } from "lucide-react"
import type { CartItem as CartItemType } from "@/types"

interface CartItemProps {
  item: CartItemType
}

export function CartItem({ item }: CartItemProps) {
  const [quantity, setQuantity] = useState(item.quantity)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleUpdate = async (newQuantity: number) => {
    if (newQuantity < 1) return

    setLoading(true)
    try {
      await updateCartItem(item.id, newQuantity)
      setQuantity(newQuantity)
      router.refresh()
    } catch (error) {
      console.error("Failed to update cart:", error)
      // Reset to previous quantity on error
      setQuantity(item.quantity)
    } finally {
      setLoading(false)
    }
  }

  const handleRemove = async () => {
    if (!confirm("Êtes-vous sûr de vouloir supprimer cet article?")) return

    setLoading(true)
    try {
      await removeCartItem(item.id)
      router.refresh()
    } catch (error) {
      console.error("Failed to remove item:", error)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex gap-4 p-4 bg-white border border-gray-200 rounded-lg mb-4">
      {/* Product Info */}
      <div className="flex-1">
        <h3 className="font-semibold text-gray-900 mb-1">
          {item.product_title}
        </h3>
        <p className="text-sm text-gray-600">
          {item.unit_price} HTG × {item.quantity} = {item.subtotal} HTG
        </p>
      </div>

      {/* Quantity Control */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => handleUpdate(quantity - 1)}
          disabled={loading || quantity <= 1}
          className="p-1 border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
          aria-label="Decrease quantity"
        >
          −
        </button>
        <input
          type="number"
          min="1"
          value={quantity}
          onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
          onBlur={(e) => {
            const newQuantity = parseInt(e.target.value) || 1
            if (newQuantity !== quantity) {
              handleUpdate(newQuantity)
            }
          }}
          disabled={loading}
          className="w-16 px-2 py-1 border border-gray-300 rounded text-center disabled:opacity-50"
        />
        <button
          onClick={() => handleUpdate(quantity + 1)}
          disabled={loading}
          className="p-1 border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
          aria-label="Increase quantity"
        >
          +
        </button>
      </div>

      {/* Total Price */}
      <div className="font-bold text-gray-900 min-w-[80px] text-right">
        {item.subtotal} HTG
      </div>

      {/* Remove Button */}
      <button
        onClick={handleRemove}
        disabled={loading}
        className="text-red-600 hover:text-red-800 p-2 disabled:opacity-50"
        aria-label="Remove item"
      >
        {loading ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <Trash2 className="w-5 h-5" />
        )}
      </button>
    </div>
  )
}
