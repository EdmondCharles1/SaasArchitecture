"use client"

import { useEffect, useState } from "react"
import { getAddresses } from "@/lib/api/addresses"
import { AddressCard } from "./AddressCard"
import { AddressForm } from "./AddressForm"
import type { Address } from "@/lib/api/addresses"
import { AlertCircle, Loader, Plus } from "lucide-react"

export function AddressesList() {
  const [addresses, setAddresses] = useState<Address[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  useEffect(() => {
    loadAddresses()
  }, [])

  const loadAddresses = async () => {
    try {
      setIsLoading(true)
      setError(null)
      const response = await getAddresses()
      setAddresses(response.addresses)
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors du chargement des adresses"
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }

  const handleAddressCreated = async () => {
    setShowForm(false)
    await loadAddresses()
  }

  const handleAddressUpdated = async () => {
    setEditingId(null)
    await loadAddresses()
  }

  const handleAddressDeleted = async () => {
    await loadAddresses()
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex gap-2">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-red-600 font-medium">Erreur</p>
            <p className="text-sm text-red-600">{error}</p>
          </div>
        </div>
      )}

      {/* Add Address Form */}
      {showForm || editingId ? (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-bold mb-4">
            {editingId ? "Modifier l'adresse" : "Ajouter une nouvelle adresse"}
          </h2>
          <AddressForm
            addressId={editingId || undefined}
            onSuccess={editingId ? handleAddressUpdated : handleAddressCreated}
            onCancel={() => {
              setShowForm(false)
              setEditingId(null)
            }}
          />
        </div>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-5 h-5" />
          Ajouter une adresse
        </button>
      )}

      {/* Addresses List */}
      {addresses.length > 0 ? (
        <div className="grid md:grid-cols-2 gap-6">
          {addresses.map((address) => (
            <AddressCard
              key={address.id}
              address={address}
              onEdit={(id) => setEditingId(id)}
              onDelete={handleAddressDeleted}
            />
          ))}
        </div>
      ) : (
        <div className="bg-gray-50 rounded-lg border border-gray-200 p-8 text-center">
          <p className="text-gray-600 mb-4">Vous n'avez pas encore d'adresse</p>
          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-5 h-5" />
            Ajouter une adresse
          </button>
        </div>
      )}
    </div>
  )
}
