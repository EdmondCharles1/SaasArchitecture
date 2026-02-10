import Link from "next/link"
import Image from "next/image"
import type { Product } from "@/types"

interface ProductCardProps {
  product: Product
}

export function ProductCard({ product }: ProductCardProps) {
  const isInStock = product.inventory_quantity > 0

  return (
    <Link href={`/products/${product.id}`}>
      <div className="bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow overflow-hidden h-full">
        <div className="relative w-full aspect-square bg-gray-100">
          {product.image_url ? (
            <Image
              src={product.image_url}
              alt={product.title}
              fill
              className="object-cover"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              priority={false}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-200 text-gray-400">
              No Image
            </div>
          )}

          {/* Stock badge */}
          <div className="absolute top-2 right-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                isInStock
                  ? "bg-green-100 text-green-800"
                  : "bg-red-100 text-red-800"
              }`}
            >
              {isInStock ? "En stock" : "Rupture"}
            </span>
          </div>
        </div>

        <div className="p-4">
          <h3 className="font-semibold text-lg mb-2 line-clamp-2 text-gray-800">
            {product.title}
          </h3>

          {product.description && (
            <p className="text-gray-600 text-sm line-clamp-2 mb-4">
              {product.description}
            </p>
          )}

          <div className="flex justify-between items-center">
            <span className="text-xl font-bold text-blue-600">
              {product.price || "N/A"} HTG
            </span>
            <button className="bg-blue-600 text-white px-3 py-2 rounded text-sm hover:bg-blue-700 transition-colors">
              Voir
            </button>
          </div>
        </div>
      </div>
    </Link>
  )
}
