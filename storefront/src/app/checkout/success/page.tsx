import Link from "next/link"
import { CheckCircle } from "lucide-react"

export const metadata = {
  title: "Commande confirmée - TDS",
  description: "Votre commande a été confirmée",
}

interface SuccessPageProps {
  searchParams: Promise<{
    order_id?: string
  }>
}

export default async function CheckoutSuccessPage({
  searchParams,
}: SuccessPageProps) {
  const params = await searchParams
  const orderId = params.order_id

  return (
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-md mx-auto text-center">
        {/* Success Icon */}
        <div className="mb-6">
          <CheckCircle className="w-20 h-20 text-green-500 mx-auto" />
        </div>

        {/* Success Message */}
        <h1 className="text-3xl font-bold text-gray-900 mb-4">
          Commande confirmée!
        </h1>

        <p className="text-gray-600 mb-8">
          Merci pour votre achat. Votre commande a été reçue et sera traitée
          rapidement.
        </p>

        {orderId && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-8">
            <p className="text-sm text-gray-600 mb-1">Numéro de commande</p>
            <p className="text-lg font-mono font-bold text-blue-600 break-all">
              {orderId}
            </p>
          </div>
        )}

        {/* What's Next */}
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 mb-8 text-left">
          <h2 className="font-semibold text-gray-900 mb-4">
            Ce qui se passe ensuite :
          </h2>
          <ol className="space-y-3 text-sm text-gray-700">
            <li className="flex gap-3">
              <span className="font-bold text-blue-600 min-w-6">1</span>
              <span>
                Vous allez recevoir un email de confirmation avec les détails
                de votre commande
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-bold text-blue-600 min-w-6">2</span>
              <span>
                Votre commande sera préparée et vous recevrez un numéro de suivi
              </span>
            </li>
            <li className="flex gap-3">
              <span className="font-bold text-blue-600 min-w-6">3</span>
              <span>
                Votre colis sera livré dans un délai de 1 à 2 jours ouvrables
              </span>
            </li>
          </ol>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-4">
          {orderId && (
            <Link
              href={`/orders/${orderId}`}
              className="flex-1 bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition-colors font-semibold"
            >
              Voir ma commande
            </Link>
          )}
          <Link
            href="/"
            className="flex-1 bg-gray-200 text-gray-900 py-3 rounded-lg hover:bg-gray-300 transition-colors font-semibold"
          >
            Continuer les achats
          </Link>
        </div>

        {/* Support Link */}
        <p className="text-sm text-gray-600 mt-8">
          Besoin d'aide?{" "}
          <a href="#" className="text-blue-600 hover:underline">
            Contactez notre support
          </a>
        </p>
      </div>
    </div>
  )
}
