"use client"

import { useState } from "react"
import { changePassword } from "@/lib/api/auth"
import { AlertCircle, Loader, Check } from "lucide-react"

export function ChangePasswordForm() {
  const [formData, setFormData] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

  const validateForm = () => {
    const errors: Record<string, string> = {}

    if (!formData.current_password) {
      errors.current_password = "Le mot de passe actuel est requis"
    }

    if (!formData.new_password) {
      errors.new_password = "Le nouveau mot de passe est requis"
    } else if (formData.new_password.length < 8) {
      errors.new_password = "Le mot de passe doit contenir au moins 8 caractères"
    }

    if (formData.new_password !== formData.confirm_password) {
      errors.confirm_password = "Les mots de passe ne correspondent pas"
    }

    if (
      formData.current_password &&
      formData.new_password &&
      formData.current_password === formData.new_password
    ) {
      errors.new_password = "Le nouveau mot de passe doit être différent du mot de passe actuel"
    }

    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
    if (validationErrors[name]) {
      setValidationErrors((prev) => ({
        ...prev,
        [name]: "",
      }))
    }
    setError(null)
    setSuccess(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!validateForm()) {
      return
    }

    try {
      setIsSubmitting(true)
      const response = await changePassword({
        current_password: formData.current_password,
        new_password: formData.new_password,
      })

      if (response.success) {
        setSuccess(true)
        setFormData({
          current_password: "",
          new_password: "",
          confirm_password: "",
        })
        setTimeout(() => setSuccess(false), 3000)
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Erreur lors du changement du mot de passe"
      setError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex gap-2">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {success && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex gap-2">
          <Check className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-green-600">
            Mot de passe changé avec succès
          </p>
        </div>
      )}

      <div>
        <label
          htmlFor="current_password"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Mot de passe actuel
        </label>
        <input
          id="current_password"
          name="current_password"
          type="password"
          value={formData.current_password}
          onChange={handleChange}
          disabled={isSubmitting}
          placeholder="••••••••"
          className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500 ${
            validationErrors.current_password
              ? "border-red-300 focus:ring-red-500"
              : "border-gray-300 focus:ring-blue-500"
          }`}
          required
        />
        {validationErrors.current_password && (
          <p className="text-red-600 text-sm mt-1">
            {validationErrors.current_password}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="new_password"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Nouveau mot de passe
        </label>
        <input
          id="new_password"
          name="new_password"
          type="password"
          value={formData.new_password}
          onChange={handleChange}
          disabled={isSubmitting}
          placeholder="••••••••"
          className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500 ${
            validationErrors.new_password
              ? "border-red-300 focus:ring-red-500"
              : "border-gray-300 focus:ring-blue-500"
          }`}
          required
        />
        {validationErrors.new_password && (
          <p className="text-red-600 text-sm mt-1">
            {validationErrors.new_password}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="confirm_password"
          className="block text-sm font-medium text-gray-700 mb-1"
        >
          Confirmer le nouveau mot de passe
        </label>
        <input
          id="confirm_password"
          name="confirm_password"
          type="password"
          value={formData.confirm_password}
          onChange={handleChange}
          disabled={isSubmitting}
          placeholder="••••••••"
          className={`w-full px-4 py-2 border rounded-lg focus:ring-2 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500 ${
            validationErrors.confirm_password
              ? "border-red-300 focus:ring-red-500"
              : "border-gray-300 focus:ring-blue-500"
          }`}
          required
        />
        {validationErrors.confirm_password && (
          <p className="text-red-600 text-sm mt-1">
            {validationErrors.confirm_password}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-medium"
      >
        {isSubmitting ? (
          <>
            <Loader className="w-4 h-4 animate-spin" />
            Changement en cours...
          </>
        ) : (
          "Changer le mot de passe"
        )}
      </button>
    </form>
  )
}
