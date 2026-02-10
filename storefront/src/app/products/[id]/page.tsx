import { getProduct, getCatalog } from "@/lib/api/catalog"
import { ProductImages } from "@/components/product/ProductImages"
import { ProductInfo } from "@/components/product/ProductInfo"
import { AddToCartButton } from "@/components/product/AddToCartButton"
import { notFound } from "next/navigation"

export const revalidate = 300 // ISR: 5 minutes

export async function generateStaticParams() {
  try {
    const { products } = await getCatalog({ limit: 100 })
    return products.map((product) => ({
      id: product.id,
    }))
  } catch (error) {
    console.error("Error generating static params:", error)
    return []
  }
}

export async function generateMetadata({ params }: { params: { id: string } }) {
  try {
    const { product } = await getProduct(params.id)
    return {
      title: `${product.title} - TDS`,
      description: product.description || "Achetez ce produit sur TDS",
    }
  } catch (error) {
    return {
      title: "Produit non trouvé",
    }
  }
}

export default async function ProductPage({
  params,
}: {
  params: { id: string }
}) {
  try {
    const { product } = await getProduct(params.id)

    return (
      <div className="container mx-auto px-4 py-8">
        <div className="grid md:grid-cols-2 gap-8">
          {/* Product Images */}
          <div>
            <ProductImages images={[product.image_url]} title={product.title} />
          </div>

          {/* Product Details and Add to Cart */}
          <div className="space-y-8">
            <ProductInfo product={product} />

            <AddToCartButton
              productId={product.id}
              isInStock={product.inventory_quantity > 0}
            />

            {/* Additional Info */}
            <div className="border-t pt-6 space-y-4">
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">
                  Détails du produit
                </h3>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-gray-600">ID du produit</dt>
                    <dd className="font-mono text-gray-900">{product.id}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-gray-600">Stock disponible</dt>
                    <dd className="font-medium text-gray-900">
                      {product.inventory_quantity} unités
                    </dd>
                  </div>
                  {product.created_at && (
                    <div className="flex justify-between">
                      <dt className="text-gray-600">Ajouté le</dt>
                      <dd className="text-gray-900">
                        {new Date(product.created_at).toLocaleDateString(
                          "fr-HT"
                        )}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>
          </div>
        </div>

        {/* Related Products Section */}
        <div className="mt-16 border-t pt-8">
          <h2 className="text-2xl font-bold mb-4">Produits similaires</h2>
          <p className="text-gray-600">
            Découvrez d'autres produits dans notre catalogue
          </p>
        </div>
      </div>
    )
  } catch (error) {
    console.error("Error loading product:", error)
    notFound()
  }
}
