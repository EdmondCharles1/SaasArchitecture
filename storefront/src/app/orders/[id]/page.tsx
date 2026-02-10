import Link from "next/link"
import { getOrderById } from "@/lib/api/orders"
import { formatDate, formatDateTime } from "@/lib/format"
import { notFound } from "next/navigation"

export const metadata = {
  title: "Détails de la commande - TDS",
}

interface OrderDetailPageProps {
  params: {
    id: string
  }
}

export default async function OrderDetailPage({
  params,
}: OrderDetailPageProps) {
  try {
    const { order } = await getOrderById(params.id)

    const stateLabels: Record<string, string> = {
      draft: "Brouillon",
      pending_payment: "En attente de paiement",
      authorized: "Paiement confirmé",
      captured: "Capturé",
      fulfilled: "Livré",
      cancelled: "Annulé",
      refunded: "Remboursé",
    }

    const stateColors: Record<string, string> = {
      draft: "bg-gray-100 text-gray-800",
      pending_payment: "bg-yellow-100 text-yellow-800",
      authorized: "bg-green-100 text-green-800",
      captured: "bg-green-100 text-green-800",
      fulfilled: "bg-blue-100 text-blue-800",
      cancelled: "bg-red-100 text-red-800",
      refunded: "bg-purple-100 text-purple-800",
    }

    return (
      <div className="container mx-auto px-4 py-8">
        <Link href="/orders" className="text-blue-600 hover:underline mb-4 block">
          ← Retour à mes commandes
        </Link>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Order Details */}
          <div className="lg:col-span-2 space-y-6">
            {/* Header */}
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h1 className="text-3xl font-bold text-gray-900">
                    Commande #{order.reference_id}
                  </h1>
                  <p className="text-gray-600 text-sm mt-1">
                    Passée le {formatDateTime(order.created_at)}
                  </p>
                </div>
                <span
                  className={`px-4 py-2 rounded-lg font-semibold ${
                    stateColors[order.state] || "bg-gray-100 text-gray-800"
                  }`}
                >
                  {stateLabels[order.state] || order.state}
                </span>
              </div>
            </div>

            {/* Items */}
            {order.items && order.items.length > 0 && (
              <div className="bg-white border border-gray-200 rounded-lg p-6">
                <h2 className="text-lg font-bold text-gray-900 mb-4">
                  Articles commandés
                </h2>
                <div className="space-y-3 border-b border-gray-200 pb-4 mb-4">
                  {order.items.map((item, index) => (
                    <div
                      key={index}
                      className="flex justify-between text-sm"
                    >
                      <div>
                        <p className="font-medium text-gray-900">
                          ID Produit: {item.product_id}
                        </p>
                        <p className="text-gray-600">Quantité: {item.quantity}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Order Summary Sidebar */}
          <div className="lg:col-span-1">
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 sticky top-20">
              <h2 className="text-lg font-bold text-gray-900 mb-6">
                Résumé
              </h2>

              <div className="space-y-3 mb-6">
                <div className="flex justify-between text-gray-700">
                  <span>Sous-total</span>
                  <span className="font-medium">{order.subtotal} HTG</span>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>Livraison</span>
                  <span className="font-medium text-green-600">Gratuit</span>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>TCA (10%)</span>
                  <span className="font-medium">{order.tax_total} HTG</span>
                </div>
                <div className="border-t border-gray-300 pt-3 flex justify-between items-center">
                  <span className="font-bold text-gray-900">Total</span>
                  <span className="text-2xl font-bold text-blue-600">
                    {order.total} HTG
                  </span>
                </div>
              </div>

              {/* Order Info */}
              <div className="space-y-4 border-t border-gray-300 pt-6">
                <div>
                  <p className="text-xs text-gray-600 mb-1">État de la commande</p>
                  <p className="font-semibold text-gray-900">
                    {stateLabels[order.state] || order.state}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600 mb-1">Date de création</p>
                  <p className="font-semibold text-gray-900">
                    {formatDate(order.created_at)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600 mb-1">Dernière mise à jour</p>
                  <p className="font-semibold text-gray-900">
                    {formatDate(order.updated_at)}
                  </p>
                </div>
              </div>

              <button className="w-full mt-6 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium">
                Contacter le support
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  } catch (error) {
    console.error("Error loading order:", error)
    notFound()
  }
}
