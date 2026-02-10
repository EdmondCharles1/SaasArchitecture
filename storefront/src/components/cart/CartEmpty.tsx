import Link from "next/link"
import { ShoppingBag } from "lucide-react"

export function CartEmpty() {
  return (
    <div className="container mx-auto px-4 py-16">
      <div className="text-center">
        <ShoppingBag className="w-16 h-16 text-gray-400 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-gray-900 mb-2">
          Votre panier est vide
        </h2>
        <p className="text-gray-600 mb-8">
          Commencez à faire vos achats pour remplir votre panier
        </p>
        <Link
          href="/"
          className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
        >
          Continuer les achats
        </Link>
      </div>
    </div>
  )
}
