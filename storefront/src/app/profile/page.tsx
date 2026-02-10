"use client"

import { Metadata } from "next"
import { useAuth } from "@/lib/auth-context"
import { redirect } from "next/navigation"
import { ProfileForm } from "@/components/profile/ProfileForm"
import { Loader } from "lucide-react"

export default function ProfilePage() {
  const { user, isLoading, isAuthenticated } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    redirect("/login")
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold mb-8">Mon Profil</h1>

        <div className="bg-white rounded-lg shadow p-8">
          <div className="mb-6">
            <p className="text-gray-600">
              Compte créé le{" "}
              <span className="font-medium text-gray-900">
                {new Date().toLocaleDateString("fr-HT")}
              </span>
            </p>
            <p className="text-gray-600">
              Email:{" "}
              <span className="font-medium text-gray-900">{user.email}</span>
            </p>
          </div>

          <hr className="my-6" />

          <h2 className="text-xl font-bold mb-4">Informations personnelles</h2>
          <ProfileForm user={user} />
        </div>
      </div>
    </div>
  )
}
