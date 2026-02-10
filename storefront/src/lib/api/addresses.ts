import { fetchAPI } from "./client"

export interface Address {
  id: string
  customer_id: string
  type: "shipping" | "billing"
  first_name: string
  last_name: string
  phone?: string
  address_1: string
  address_2?: string
  city: string
  province?: string
  postal_code: string
  country: string
  is_default: boolean
  metadata?: Record<string, any>
  created_at: string
  updated_at: string
}

export interface AddressInput {
  first_name: string
  last_name: string
  phone?: string
  address_1: string
  address_2?: string
  city: string
  province?: string
  postal_code: string
  country: string
  type: "shipping" | "billing"
  is_default?: boolean
}

/**
 * Get all addresses for the authenticated customer
 */
export async function getAddresses(): Promise<{ addresses: Address[] }> {
  return fetchAPI<{ addresses: Address[] }>("/store/customers/me/addresses")
}

/**
 * Get a specific address
 */
export async function getAddress(id: string): Promise<{ address: Address }> {
  return fetchAPI<{ address: Address }>(
    `/store/customers/me/addresses/${id}`
  )
}

/**
 * Create a new address
 */
export async function createAddress(
  data: AddressInput
): Promise<{ address: Address; success: boolean; message: string }> {
  return fetchAPI<{
    address: Address
    success: boolean
    message: string
  }>("/store/customers/me/addresses", {
    method: "POST",
    body: JSON.stringify(data),
  })
}

/**
 * Update an address
 */
export async function updateAddress(
  id: string,
  data: Partial<AddressInput>
): Promise<{ address: Address; success: boolean; message: string }> {
  return fetchAPI<{
    address: Address
    success: boolean
    message: string
  }>(`/store/customers/me/addresses/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  })
}

/**
 * Delete an address
 */
export async function deleteAddress(
  id: string
): Promise<{ success: boolean; message: string }> {
  return fetchAPI<{ success: boolean; message: string }>(
    `/store/customers/me/addresses/${id}`,
    {
      method: "DELETE",
    }
  )
}
