import { fetchAPI } from "./client"
import type { Product, CatalogResponse } from "@/types"

export async function getCatalog(params: {
  page?: number
  limit?: number
  search?: string
  in_stock?: boolean
} = {}): Promise<CatalogResponse> {
  const query = new URLSearchParams()
  if (params.page) query.set("page", params.page.toString())
  if (params.limit) query.set("limit", params.limit.toString())
  if (params.search) query.set("search", params.search)
  if (params.in_stock) query.set("in_stock", "true")

  const queryString = query.toString()
  const endpoint = `/store/catalog/aggregated${queryString ? `?${queryString}` : ""}`

  return fetchAPI<CatalogResponse>(endpoint, {
    next: {
      revalidate: 300, // ISR: revalidate every 5 minutes
    },
  })
}

export async function getProduct(id: string): Promise<{ product: Product }> {
  return fetchAPI<{ product: Product }>(`/store/products/${id}`, {
    next: {
      revalidate: 300, // ISR: 5 minutes
    },
  })
}
