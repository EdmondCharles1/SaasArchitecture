import { Metadata } from "next"
import { LoginForm } from "@/components/auth/LoginForm"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Connexion - TDS",
  description: "Connectez-vous à votre compte TDS",
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-md mx-auto bg-white rounded-lg shadow p-8">
        <h1 className="text-3xl font-bold text-center mb-2">Connexion</h1>
        <p className="text-center text-gray-600 mb-8">
          Connectez-vous à votre compte TDS
        </p>

        <LoginForm />

        <div className="mt-6 text-center">
          <p className="text-gray-600 text-sm">
            Vous n'avez pas de compte?{" "}
            <Link href="/register" className="text-blue-600 hover:text-blue-700 font-medium">
              S'inscrire
            </Link>
          </p>
        </div>

        <div className="mt-4 text-center">
          <Link
            href="/forgot-password"
            className="text-sm text-gray-600 hover:text-blue-600"
          >
            Mot de passe oublié?
          </Link>
        </div>
      </div>
    </div>
  )
}
