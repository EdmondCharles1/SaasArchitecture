"use client"

import { useState } from "react"
import { deleteAddress } from "@/lib/api/addresses"
import type { Address } from "@/lib/api/addresses"
import { Edit2, Trash2, Loader, AlertCircle } from "lucide-react"

interface AddressCardProps {
  address: Address
  onEdit: (id: string) => void
  onDelete: () => void
}

export function AddressCard({ address, onEdit, onDelete }: AddressCardProps) {
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDelete = async () => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer cette adresse?")) {
      return
    }

    try {
      setIsDeleting(true)
      setError(null)
      await deleteAddress(address.id)
      onDelete()
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors de la suppression de l'adresse"
      setError(message)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded p-2 mb-4 flex gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      <div className="flex justify-between items-start mb-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <h3 className="font-bold text-lg">
              {address.first_name} {address.last_name}
            </h3>
            <span className="inline-block bg-blue-100 text-blue-800 px-2 py-1 rounded text-xs font-medium">
              {address.type === "shipping" ? "Livraison" : "Facturation"}
            </span>
            {address.is_default && (
              <span className="inline-block bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-medium">
                Par défaut
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onEdit(address.id)}
            disabled={isDeleting}
            className="p-2 text-gray-600 hover:text-blue-600 transition-colors disabled:opacity-50"
            title="Modifier"
          >
            <Edit2 className="w-5 h-5" />
          </button>
          <button
            onClick={handleDelete}
            disabled={isDeleting}
            className="p-2 text-gray-600 hover:text-red-600 transition-colors disabled:opacity-50 flex items-center gap-1"
            title="Supprimer"
          >
            {isDeleting ? (
              <Loader className="w-5 h-5 animate-spin" />
            ) : (
              <Trash2 className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      <div className="space-y-1 text-sm text-gray-600">
        <p>{address.address_1}</p>
        {address.address_2 && <p>{address.address_2}</p>}
        <p>
          {address.postal_code} {address.city}
          {address.province && `, ${address.province}`}
        </p>
        <p>{address.country}</p>
        {address.phone && <p>Tél: {address.phone}</p>}
      </div>
    </div>
  )
}
