import type { Product } from "@/types"
import { Star } from "lucide-react"

interface ProductInfoProps {
  product: Product
}

export function ProductInfo({ product }: ProductInfoProps) {
  const isInStock = product.inventory_quantity > 0

  return (
    <div className="space-y-6">
      {/* Title and Price */}
      <div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          {product.title}
        </h1>

        <div className="flex items-center gap-2 mb-4">
          <div className="flex items-center gap-1">
            {[...Array(5)].map((_, i) => (
              <Star
                key={i}
                className="w-5 h-5 fill-yellow-400 text-yellow-400"
              />
            ))}
          </div>
          <span className="text-gray-600">(32 avis)</span>
        </div>

        <div className="text-4xl font-bold text-blue-600 mb-4">
          {product.price || "N/A"} HTG
        </div>
      </div>

      {/* Stock Status */}
      <div>
        <div className="text-sm font-medium mb-2">Disponibilité</div>
        <div className={`inline-block px-4 py-2 rounded-lg font-semibold ${
          isInStock
            ? "bg-green-100 text-green-800"
            : "bg-red-100 text-red-800"
        }`}>
          {isInStock ? (
            <>
              ✓ En stock ({product.inventory_quantity} unités disponibles)
            </>
          ) : (
            <>✗ Rupture de stock</>
          )}
        </div>
      </div>

      {/* Description */}
      {product.description && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-2">
            Description
          </h2>
          <p className="text-gray-700 leading-relaxed">
            {product.description}
          </p>
        </div>
      )}

      {/* Shipping Info */}
      <div className="border-t pt-6">
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="text-2xl">🚚</div>
            <div>
              <div className="font-semibold text-gray-900">Livraison</div>
              <p className="text-sm text-gray-600">Livraison en 1-2 jours ouvrables</p>
            </div>
          </div>

          <div className="flex gap-3">
            <div className="text-2xl">🛡️</div>
            <div>
              <div className="font-semibold text-gray-900">Garantie</div>
              <p className="text-sm text-gray-600">Garantie 30 jours satisfait ou remboursé</p>
            </div>
          </div>

          <div className="flex gap-3">
            <div className="text-2xl">💳</div>
            <div>
              <div className="font-semibold text-gray-900">Paiement sécurisé</div>
              <p className="text-sm text-gray-600">Paiement via MonCash</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
