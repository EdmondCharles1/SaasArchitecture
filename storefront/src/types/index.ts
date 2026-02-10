export type Product = {
  id: string
  title: string
  description?: string
  image_url?: string
  inventory_quantity: number
  price?: number
  created_at?: string
  updated_at?: string
}

export type CartItem = {
  id: string
  product_id: string
  product_title: string
  quantity: number
  unit_price: number
  subtotal: number
}

export type Cart = {
  id: string
  items: CartItem[]
  subtotal: number
  tax_total: number
  total: number
}

export type Order = {
  id: string
  reference_id: string
  state: "draft" | "pending_payment" | "authorized" | "captured" | "fulfilled" | "cancelled" | "refunded"
  subtotal: number
  tax_total: number
  total: number
  items: Array<{ product_id: string; quantity: number }>
  created_at: string
  updated_at: string
}

export type CatalogResponse = {
  products: Product[]
  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
}

export type APIResponse<T> = {
  success: boolean
  data?: T
  error?: string
}
