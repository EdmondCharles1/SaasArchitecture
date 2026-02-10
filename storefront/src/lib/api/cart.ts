import { fetchAPI } from "./client"
import type { Cart } from "@/types"

export async function getCart(): Promise<{ cart: Cart }> {
  return fetchAPI<{ cart: Cart }>("/store/cart")
}

export async function addToCart(
  productId: string,
  quantity: number
): Promise<{ cart: Cart }> {
  return fetchAPI<{ cart: Cart }>("/store/cart/items", {
    method: "POST",
    body: JSON.stringify({ product_id: productId, quantity }),
  })
}

export async function updateCartItem(
  lineItemId: string,
  quantity: number
): Promise<{ cart: Cart }> {
  return fetchAPI<{ cart: Cart }>(`/store/cart/items/${lineItemId}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  })
}

export async function removeCartItem(lineItemId: string): Promise<{ cart: Cart }> {
  return fetchAPI<{ cart: Cart }>(`/store/cart/items/${lineItemId}`, {
    method: "DELETE",
  })
}
