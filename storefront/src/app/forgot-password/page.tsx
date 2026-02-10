import { Metadata } from "next"
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Mot de passe oublié - TDS",
  description: "Réinitialisez votre mot de passe TDS",
}

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-md mx-auto bg-white rounded-lg shadow p-8">
        <h1 className="text-3xl font-bold text-center mb-2">Mot de passe oublié</h1>
        <p className="text-center text-gray-600 mb-8">
          Entrez votre adresse email pour recevoir un lien de réinitialisation
        </p>

        <ForgotPasswordForm />

        <div className="mt-6 text-center">
          <p className="text-gray-600 text-sm">
            Vous vous souvenez de votre mot de passe?{" "}
            <Link href="/login" className="text-blue-600 hover:text-blue-700 font-medium">
              Se connecter
            </Link>
          </p>
        </div>

        <div className="mt-4 text-center">
          <Link
            href="/register"
            className="text-sm text-gray-600 hover:text-blue-600"
          >
            Créer un nouveau compte
          </Link>
        </div>
      </div>
    </div>
  )
}
