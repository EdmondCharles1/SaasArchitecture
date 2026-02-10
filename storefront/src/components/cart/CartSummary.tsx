import type { Cart } from "@/types"

interface CartSummaryProps {
  cart: Cart
}

export function CartSummary({ cart }: CartSummaryProps) {
  return (
    <div className="bg-gray-50 p-6 rounded-lg border border-gray-200">
      <h2 className="text-xl font-bold text-gray-900 mb-6">Résumé de la commande</h2>

      <div className="space-y-4">
        {/* Subtotal */}
        <div className="flex justify-between text-gray-700">
          <span>Sous-total</span>
          <span className="font-medium">{cart.subtotal} HTG</span>
        </div>

        {/* Shipping (optional) */}
        <div className="flex justify-between text-gray-700">
          <span>Livraison</span>
          <span className="font-medium text-green-600">Gratuit</span>
        </div>

        {/* Tax - Haiti TCA 10% */}
        <div className="flex justify-between text-gray-700">
          <span>TCA (Taxe sur la Consommation)</span>
          <span className="font-medium">
            {cart.tax_total} HTG
            <span className="text-sm text-gray-500 ml-1">(10%)</span>
          </span>
        </div>

        {/* Total */}
        <div className="border-t border-gray-300 pt-4 flex justify-between items-center">
          <span className="text-lg font-bold text-gray-900">Total</span>
          <span className="text-2xl font-bold text-blue-600">{cart.total} HTG</span>
        </div>
      </div>

      {/* Note about tax */}
      <div className="mt-6 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
        <p>
          <strong>Note:</strong> La TCA (Taxe sur la Consommation Annuelle) de 10% est appliquée automatiquement.
        </p>
      </div>
    </div>
  )
}
