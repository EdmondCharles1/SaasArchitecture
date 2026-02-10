"use client"

import { useAuth } from "@/lib/auth-context"
import { redirect } from "next/navigation"
import { AddressesList } from "@/components/addresses/AddressesList"
import { Loader } from "lucide-react"

export default function AddressesPage() {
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
      <div className="max-w-4xl">
        <h1 className="text-3xl font-bold mb-8">Mes Adresses</h1>

        <AddressesList />
      </div>
    </div>
  )
}
