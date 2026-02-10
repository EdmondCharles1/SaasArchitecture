import { Metadata } from "next"
import { RegisterForm } from "@/components/auth/RegisterForm"
import Link from "next/link"

export const metadata: Metadata = {
  title: "S'inscrire - TDS",
  description: "Créez votre compte TDS",
}

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-md mx-auto bg-white rounded-lg shadow p-8">
        <h1 className="text-3xl font-bold text-center mb-2">S'inscrire</h1>
        <p className="text-center text-gray-600 mb-8">
          Créez votre compte TDS
        </p>

        <RegisterForm />

        <div className="mt-6 text-center">
          <p className="text-gray-600 text-sm">
            Vous avez déjà un compte?{" "}
            <Link href="/login" className="text-blue-600 hover:text-blue-700 font-medium">
              Se connecter
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
