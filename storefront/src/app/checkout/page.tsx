import { redirect } from "next/navigation"
import { getCart } from "@/lib/api/cart"
import { CheckoutForm } from "@/components/checkout/CheckoutForm"
import { OrderSummary } from "@/components/checkout/OrderSummary"

export const dynamic = "force-dynamic"
export const metadata = {
  title: "Paiement - TDS",
  description: "Finalisez votre achat",
}

export default async function CheckoutPage() {
  try {
    const { cart } = await getCart()

    // Redirect to cart if empty
    if (!cart.items || cart.items.length === 0) {
      redirect("/cart")
    }

    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Paiement</h1>
        <p className="text-gray-600 mb-8">
          Veuillez fournir vos informations personnelles pour finaliser votre commande.
        </p>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Checkout Form */}
          <div className="lg:col-span-2">
            <div className="bg-white p-6 rounded-lg border border-gray-200">
              <CheckoutForm cart={cart} />
            </div>

            {/* Security Badge */}
            <div className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-600">
              <span>🔒</span>
              <span>Connexion sécurisée (SSL/TLS)</span>
            </div>
          </div>

          {/* Order Summary */}
          <div className="lg:col-span-1">
            <OrderSummary cart={cart} />
          </div>
        </div>
      </div>
    )
  } catch (error) {
    console.error("Error loading checkout:", error)

    return (
      <div className="container mx-auto px-4 py-16">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">
            Erreur
          </h1>
          <p className="text-gray-600 mb-8">
            Impossible de charger la page de paiement. Veuillez réessayer.
          </p>
        </div>
      </div>
    )
  }
}
