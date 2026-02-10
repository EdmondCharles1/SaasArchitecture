import type { Cart } from "@/types"

interface OrderSummaryProps {
  cart: Cart
}

export function OrderSummary({ cart }: OrderSummaryProps) {
  return (
    <div className="bg-gray-50 p-6 rounded-lg border border-gray-200 sticky top-20">
      <h2 className="text-xl font-bold text-gray-900 mb-6">
        Résumé de la commande
      </h2>

      {/* Items List */}
      <div className="space-y-3 mb-6 border-b border-gray-200 pb-6">
        {cart.items.map((item) => (
          <div key={item.id} className="flex justify-between text-sm">
            <span className="text-gray-700">
              {item.product_title} × {item.quantity}
            </span>
            <span className="font-medium text-gray-900">{item.subtotal} HTG</span>
          </div>
        ))}
      </div>

      {/* Totals */}
      <div className="space-y-3 mb-6">
        <div className="flex justify-between text-gray-700">
          <span>Sous-total</span>
          <span className="font-medium">{cart.subtotal} HTG</span>
        </div>

        <div className="flex justify-between text-gray-700">
          <span>Livraison</span>
          <span className="font-medium text-green-600">Gratuit</span>
        </div>

        <div className="flex justify-between text-gray-700">
          <span className="flex items-center gap-1">
            TCA (10%)
            <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
              Haiti
            </span>
          </span>
          <span className="font-medium">{cart.tax_total} HTG</span>
        </div>

        <div className="border-t border-gray-300 pt-3 flex justify-between items-center">
          <span className="font-bold text-gray-900">Total</span>
          <span className="text-2xl font-bold text-blue-600">
            {cart.total} HTG
          </span>
        </div>
      </div>

      {/* Payment Info */}
      <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
        <p>
          <strong>💳 Paiement sécurisé via MonCash</strong>
        </p>
        <p className="text-xs mt-1">
          Vous serez redirigé vers la plateforme de paiement MonCash après
          validation de votre commande.
        </p>
      </div>
    </div>
  )
}
