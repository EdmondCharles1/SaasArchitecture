import { fetchAPI } from "./client"
import type { Order } from "@/types"

export async function getOrders(): Promise<{ orders: Order[] }> {
  return fetchAPI<{ orders: Order[] }>("/store/orders")
}

export async function getOrderById(id: string): Promise<{ order: Order }> {
  return fetchAPI<{ order: Order }>(`/store/orders/${id}`)
}

export async function createOrder(data: {
  cart_id: string
  customer: {
    name: string
    email: string
    phone: string
  }
}): Promise<{ order: Order; payment_url?: string }> {
  return fetchAPI<{ order: Order; payment_url?: string }>("/store/checkout", {
    method: "POST",
    body: JSON.stringify(data),
  })
}
