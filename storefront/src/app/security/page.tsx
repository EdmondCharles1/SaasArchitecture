"use client"

import { useAuth } from "@/lib/auth-context"
import { redirect } from "next/navigation"
import { ChangePasswordForm } from "@/components/security/ChangePasswordForm"
import { Loader } from "lucide-react"

export default function SecurityPage() {
  const { isLoading, isAuthenticated } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    )
  }

  if (!isAuthenticated) {
    redirect("/login")
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold mb-8">Sécurité</h1>

        <div className="bg-white rounded-lg shadow p-8">
          <h2 className="text-xl font-bold mb-6">Changer le mot de passe</h2>
          <ChangePasswordForm />
        </div>
      </div>
    </div>
  )
}
