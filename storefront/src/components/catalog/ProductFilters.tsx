"use client"

import { useSearchParams, useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { Search } from "lucide-react"

export function ProductFilters() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [search, setSearch] = useState(searchParams.get("search") || "")
  const [isPending, startTransition] = useTransition()

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    startTransition(() => {
      const params = new URLSearchParams(searchParams)
      if (search.trim()) {
        params.set("search", search)
      } else {
        params.delete("search")
      }
      params.set("page", "1")
      router.push(`/?${params.toString()}`)
    })
  }

  const toggleInStock = () => {
    startTransition(() => {
      const params = new URLSearchParams(searchParams)
      const current = params.get("in_stock") === "true"
      if (current) {
        params.delete("in_stock")
      } else {
        params.set("in_stock", "true")
      }
      params.set("page", "1")
      router.push(`/?${params.toString()}`)
    })
  }

  const isInStockActive = searchParams.get("in_stock") === "true"

  return (
    <div className="mb-8 flex flex-col sm:flex-row gap-4">
      <form onSubmit={handleSearch} className="flex-1">
        <div className="relative">
          <Search className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
          <input
            type="search"
            placeholder="Rechercher un produit..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            disabled={isPending}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500 disabled:opacity-50"
          />
        </div>
      </form>

      <button
        onClick={toggleInStock}
        disabled={isPending}
        className={`px-4 py-2 rounded-lg font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
          isInStockActive
            ? "bg-blue-600 text-white hover:bg-blue-700"
            : "bg-gray-200 text-gray-800 hover:bg-gray-300"
        }`}
      >
        {isInStockActive ? "✓ En stock" : "En stock"}
      </button>
    </div>
  )
}
