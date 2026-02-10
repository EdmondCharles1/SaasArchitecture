"use client"

import { useEffect, useState } from "react"
import {
  getAddress,
  createAddress,
  updateAddress,
  type Address,
  type AddressInput,
} from "@/lib/api/addresses"
import { AlertCircle, Loader } from "lucide-react"

interface AddressFormProps {
  addressId?: string
  onSuccess: () => void
  onCancel: () => void
}

const COUNTRIES = ["HT", "US", "CA", "FR", "DE", "GB"]
const ADDRESS_TYPES: Array<{ value: "shipping" | "billing"; label: string }> = [
  { value: "shipping", label: "Adresse de livraison" },
  { value: "billing", label: "Adresse de facturation" },
]

export function AddressForm({ addressId, onSuccess, onCancel }: AddressFormProps) {
  const [formData, setFormData] = useState<AddressInput>({
    first_name: "",
    last_name: "",
    phone: "",
    address_1: "",
    address_2: "",
    city: "",
    province: "",
    postal_code: "",
    country: "HT",
    type: "shipping",
    is_default: false,
  })
  const [isLoading, setIsLoading] = useState(!!addressId)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (addressId) {
      loadAddress()
    }
  }, [addressId])

  const loadAddress = async () => {
    if (!addressId) return

    try {
      setIsLoading(true)
      const response = await getAddress(addressId)
      const address = response.address

      setFormData({
        first_name: address.first_name,
        last_name: address.last_name,
        phone: address.phone || "",
        address_1: address.address_1,
        address_2: address.address_2 || "",
        city: address.city,
        province: address.province || "",
        postal_code: address.postal_code,
        country: address.country,
        type: address.type,
        is_default: address.is_default,
      })
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors du chargement de l'adresse"
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }

  const validateForm = () => {
    const errors: Record<string, string> = {}

    if (!formData.first_name) errors.first_name = "Le prénom est requis"
    if (!formData.last_name) errors.last_name = "Le nom est requis"
    if (!formData.address_1) errors.address_1 = "L'adresse est requise"
    if (!formData.city) errors.city = "La ville est requise"
    if (!formData.postal_code) errors.postal_code = "Le code postal est requis"
    if (!formData.country) errors.country = "Le pays est requis"

    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target
    const checked =
      type === "checkbox" ? (e.target as HTMLInputElement).checked : undefined

    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }))

    if (validationErrors[name]) {
      setValidationErrors((prev) => ({
        ...prev,
        [name]: "",
      }))
    }
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!validateForm()) {
      return
    }

    try {
      setIsSubmitting(true)
      if (addressId) {
        await updateAddress(addressId, formData)
      } else {
        await createAddress(formData)
      }
      onSuccess()
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors de la sauvegarde de l'adresse"
      setError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex gap-2">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      <div>
        <label htmlFor="type" className="block text-sm font-medium text-gray-700 mb-1">
          Type d'adresse
        </label>
        <select
          id="type"
          name="type"
          value={formData.type}
          onChange={handleChange}
          disabled={isSubmitting}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50"
        >
          {ADDRESS_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="first_name" className="block text-sm font-medium text-gray-700 mb-1">
            Prénom *
          </label>
          <input
            id="first_name"
            name="first_name"
            type="text"
            value={formData.first_name}
            onChange={handleChange}
            disabled={isSubmitting}
            className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 ${
              validationErrors.first_name
                ? "border-red-300 focus:ring-red-500"
                : "border-gray-300 focus:ring-blue-500"
            }`}
            required
          />
          {validationErrors.first_name && (
            <p className="text-red-600 text-sm mt-1">{validationErrors.first_name}</p>
          )}
        </div>

        <div>
          <label htmlFor="last_name" className="block text-sm font-medium text-gray-700 mb-1">
            Nom *
          </label>
          <input
            id="last_name"
            name="last_name"
            type="text"
            value={formData.last_name}
            onChange={handleChange}
            disabled={isSubmitting}
            className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 ${
              validationErrors.last_name
                ? "border-red-300 focus:ring-red-500"
                : "border-gray-300 focus:ring-blue-500"
            }`}
            required
          />
          {validationErrors.last_name && (
            <p className="text-red-600 text-sm mt-1">{validationErrors.last_name}</p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-1">
          Téléphone
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          value={formData.phone}
          onChange={handleChange}
          disabled={isSubmitting}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50"
        />
      </div>

      <div>
        <label htmlFor="address_1" className="block text-sm font-medium text-gray-700 mb-1">
          Adresse *
        </label>
        <input
          id="address_1"
          name="address_1"
          type="text"
          value={formData.address_1}
          onChange={handleChange}
          disabled={isSubmitting}
          placeholder="123 Rue de la Paix"
          className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 ${
            validationErrors.address_1
              ? "border-red-300 focus:ring-red-500"
              : "border-gray-300 focus:ring-blue-500"
          }`}
          required
        />
        {validationErrors.address_1 && (
          <p className="text-red-600 text-sm mt-1">{validationErrors.address_1}</p>
        )}
      </div>

      <div>
        <label htmlFor="address_2" className="block text-sm font-medium text-gray-700 mb-1">
          Complément d'adresse
        </label>
        <input
          id="address_2"
          name="address_2"
          type="text"
          value={formData.address_2}
          onChange={handleChange}
          disabled={isSubmitting}
          placeholder="Appartement, bureau, etc."
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50"
        />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div>
          <label htmlFor="postal_code" className="block text-sm font-medium text-gray-700 mb-1">
            Code postal *
          </label>
          <input
            id="postal_code"
            name="postal_code"
            type="text"
            value={formData.postal_code}
            onChange={handleChange}
            disabled={isSubmitting}
            className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 ${
              validationErrors.postal_code
                ? "border-red-300 focus:ring-red-500"
                : "border-gray-300 focus:ring-blue-500"
            }`}
            required
          />
          {validationErrors.postal_code && (
            <p className="text-red-600 text-sm mt-1">{validationErrors.postal_code}</p>
          )}
        </div>

        <div>
          <label htmlFor="city" className="block text-sm font-medium text-gray-700 mb-1">
            Ville *
          </label>
          <input
            id="city"
            name="city"
            type="text"
            value={formData.city}
            onChange={handleChange}
            disabled={isSubmitting}
            className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 ${
              validationErrors.city
                ? "border-red-300 focus:ring-red-500"
                : "border-gray-300 focus:ring-blue-500"
            }`}
            required
          />
          {validationErrors.city && (
            <p className="text-red-600 text-sm mt-1">{validationErrors.city}</p>
          )}
        </div>

        <div>
          <label htmlFor="province" className="block text-sm font-medium text-gray-700 mb-1">
            Province/État
          </label>
          <input
            id="province"
            name="province"
            type="text"
            value={formData.province}
            onChange={handleChange}
            disabled={isSubmitting}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50"
          />
        </div>
      </div>

      <div>
        <label htmlFor="country" className="block text-sm font-medium text-gray-700 mb-1">
          Pays *
        </label>
        <select
          id="country"
          name="country"
          value={formData.country}
          onChange={handleChange}
          disabled={isSubmitting}
          className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 ${
            validationErrors.country
              ? "border-red-300 focus:ring-red-500"
              : "border-gray-300 focus:ring-blue-500"
          }`}
          required
        >
          {COUNTRIES.map((country) => (
            <option key={country} value={country}>
              {country}
            </option>
          ))}
        </select>
        {validationErrors.country && (
          <p className="text-red-600 text-sm mt-1">{validationErrors.country}</p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          id="is_default"
          name="is_default"
          type="checkbox"
          checked={formData.is_default}
          onChange={handleChange}
          disabled={isSubmitting}
          className="w-4 h-4 rounded border-gray-300 text-blue-600"
        />
        <label htmlFor="is_default" className="text-sm text-gray-700">
          Définir comme adresse par défaut
        </label>
      </div>

      <div className="flex gap-2 pt-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 font-medium"
        >
          {isSubmitting ? (
            <>
              <Loader className="w-4 h-4 animate-spin" />
              Sauvegarde...
            </>
          ) : (
            "Enregistrer l'adresse"
          )}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
        >
          Annuler
        </button>
      </div>
    </form>
  )
}
