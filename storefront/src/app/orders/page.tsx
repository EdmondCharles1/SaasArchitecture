import Link from "next/link"
import { getOrders } from "@/lib/api/orders"
import { formatDate } from "@/lib/format"
import { Package } from "lucide-react"

export const metadata = {
  title: "Mes commandes - TDS",
  description: "Consultez l'historique de vos commandes",
}

export default async function OrdersPage() {
  try {
    const { orders } = await getOrders()

    if (!orders || orders.length === 0) {
      return (
        <div className="container mx-auto px-4 py-16">
          <h1 className="text-3xl font-bold text-gray-900 mb-8">Mes Commandes</h1>
          <div className="text-center py-16">
            <Package className="w-16 h-16 text-gray-400 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              Aucune commande
            </h2>
            <p className="text-gray-600 mb-8">
              Vous n'avez pas encore de commandes. Commencez vos achats maintenant!
            </p>
            <Link
              href="/"
              className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
            >
              Découvrir le catalogue
            </Link>
          </div>
        </div>
      )
    }

    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Mes Commandes</h1>

        <div className="space-y-4">
          {orders.map((order) => {
            const stateColors = {
              draft: "bg-gray-100 text-gray-800",
              pending_payment: "bg-yellow-100 text-yellow-800",
              authorized: "bg-green-100 text-green-800",
              captured: "bg-green-100 text-green-800",
              fulfilled: "bg-blue-100 text-blue-800",
              cancelled: "bg-red-100 text-red-800",
              refunded: "bg-purple-100 text-purple-800",
            }

            const stateLabels: Record<string, string> = {
              draft: "Brouillon",
              pending_payment: "En attente de paiement",
              authorized: "Paiement confirmé",
              captured: "Capturé",
              fulfilled: "Livré",
              cancelled: "Annulé",
              refunded: "Remboursé",
            }

            return (
              <Link
                key={order.id}
                href={`/orders/${order.id}`}
                className="block bg-white border border-gray-200 rounded-lg p-6 hover:shadow-md transition-shadow"
              >
                <div className="grid md:grid-cols-5 gap-4 items-center">
                  {/* Order Number and Date */}
                  <div>
                    <p className="text-sm text-gray-600">Numéro de commande</p>
                    <h3 className="font-bold text-gray-900">
                      #{order.reference_id}
                    </h3>
                    <p className="text-xs text-gray-600 mt-1">
                      {formatDate(order.created_at)}
                    </p>
                  </div>

                  {/* Items Count */}
                  <div>
                    <p className="text-sm text-gray-600">Articles</p>
                    <p className="font-bold text-gray-900">
                      {order.items?.length || 0} article
                      {order.items?.length !== 1 ? "s" : ""}
                    </p>
                  </div>

                  {/* Total */}
                  <div>
                    <p className="text-sm text-gray-600">Montant</p>
                    <p className="font-bold text-gray-900">{order.total} HTG</p>
                  </div>

                  {/* Status */}
                  <div>
                    <p className="text-sm text-gray-600">État</p>
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-sm font-semibold ${
                        stateColors[order.state as keyof typeof stateColors] ||
                        "bg-gray-100 text-gray-800"
                      }`}
                    >
                      {stateLabels[order.state] || order.state}
                    </span>
                  </div>

                  {/* Arrow */}
                  <div className="text-right">
                    <span className="text-blue-600 font-semibold">
                      Détails →
                    </span>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    )
  } catch (error) {
    console.error("Error loading orders:", error)

    return (
      <div className="container mx-auto px-4 py-16">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">Mes Commandes</h1>
        <div className="text-center">
          <p className="text-red-600 mb-4">
            Erreur lors du chargement de vos commandes
          </p>
          <Link href="/" className="text-blue-600 hover:underline">
            Retour à l'accueil
          </Link>
        </div>
      </div>
    )
  }
}
