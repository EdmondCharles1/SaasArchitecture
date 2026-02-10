import { Metadata } from "next"
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm"

export const metadata: Metadata = {
  title: "Réinitialiser le mot de passe - TDS",
  description: "Réinitialisez votre mot de passe TDS",
}

interface ResetPasswordPageProps {
  searchParams: { token?: string }
}

export default function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const token = searchParams.token

  if (!token) {
    return (
      <div className="min-h-screen bg-gray-50 py-12 px-4">
        <div className="max-w-md mx-auto bg-white rounded-lg shadow p-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-red-600 mb-4">
              Lien invalide
            </h1>
            <p className="text-gray-600 mb-6">
              Le lien de réinitialisation n'est pas valide ou a expiré.
            </p>
            <a
              href="/forgot-password"
              className="inline-block bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
            >
              Demander un nouveau lien
            </a>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-md mx-auto bg-white rounded-lg shadow p-8">
        <h1 className="text-3xl font-bold text-center mb-2">
          Réinitialiser le mot de passe
        </h1>
        <p className="text-center text-gray-600 mb-8">
          Entrez votre nouveau mot de passe
        </p>

        <ResetPasswordForm token={token} />
      </div>
    </div>
  )
}
