import Link from "next/link"
import { getCart } from "@/lib/api/cart"
import { CartSummary } from "@/components/cart/CartSummary"
import { CartItem } from "@/components/cart/CartItem"
import { CartEmpty } from "@/components/cart/CartEmpty"

export const dynamic = "force-dynamic" // Always fetch fresh cart
export const metadata = {
  title: "Panier - TDS",
  description: "Consultez votre panier d'achat",
}

export default async function CartPage() {
  try {
    const { cart } = await getCart()

    if (!cart.items || cart.items.length === 0) {
      return <CartEmpty />
    }

    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Panier</h1>

        <div className="grid lg:grid-cols-3 gap-8">
          {/* Cart Items */}
          <div className="lg:col-span-2">
            <div className="mb-4">
              <p className="text-sm text-gray-600">
                {cart.items.length} article
                {cart.items.length > 1 ? "s" : ""} dans votre panier
              </p>
            </div>

            {cart.items.map((item) => (
              <CartItem key={item.id} item={item} />
            ))}

            {/* Continue Shopping */}
            <Link
              href="/"
              className="inline-block text-blue-600 hover:text-blue-800 font-medium mt-4"
            >
              ← Continuer les achats
            </Link>
          </div>

          {/* Order Summary */}
          <div className="lg:col-span-1">
            <div className="sticky top-20">
              <CartSummary cart={cart} />

              <Link
                href="/checkout"
                className="block w-full bg-blue-600 text-white text-center py-3 rounded-lg hover:bg-blue-700 transition-colors font-semibold mt-6"
              >
                Procéder au paiement
              </Link>

              {/* Payment Methods */}
              <div className="mt-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
                <h3 className="font-semibold text-gray-900 mb-3 text-sm">
                  Méthodes de paiement
                </h3>
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 bg-blue-100 rounded flex items-center justify-center">
                    💳
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900">MonCash</p>
                    <p className="text-xs text-gray-600">Paiement mobile sécurisé</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  } catch (error) {
    console.error("Error loading cart:", error)

    return (
      <div className="container mx-auto px-4 py-16">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">
            Erreur
          </h1>
          <p className="text-gray-600 mb-8">
            Impossible de charger votre panier. Veuillez réessayer plus tard.
          </p>
          <Link
            href="/"
            className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Retour au catalogue
          </Link>
        </div>
      </div>
    )
  }
}
