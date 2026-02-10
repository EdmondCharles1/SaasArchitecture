import { getCatalog } from "@/lib/api/catalog"
import { ProductGrid } from "@/components/catalog/ProductGrid"
import { ProductFilters } from "@/components/catalog/ProductFilters"
import { Pagination } from "@/components/catalog/Pagination"

export const revalidate = 300 // ISR: revalidate every 5 minutes

export const metadata = {
  title: "Catalogue - TDS",
  description: "Parcourez notre sélection de produits",
}

interface PageProps {
  searchParams: Promise<{
    page?: string
    search?: string
    in_stock?: string
  }>
}

export default async function HomePage({ searchParams }: PageProps) {
  const params = await searchParams
  const page = parseInt(params.page || "1")
  const search = params.search
  const in_stock = params.in_stock === "true"

  try {
    const { products, pagination } = await getCatalog({
      page,
      limit: 20,
      search,
      in_stock,
    })

    return (
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold mb-2 text-gray-900">
            Catalogue de Produits
          </h1>
          <p className="text-gray-600">
            Découvrez nos produits de qualité à des prix compétitifs
          </p>
        </div>

        <ProductFilters />

        {products.length > 0 ? (
          <>
            <ProductGrid products={products} />
            <Pagination pagination={pagination} />

            <div className="text-center text-sm text-gray-500 mt-8">
              Affichage de {(page - 1) * 20 + 1} à{" "}
              {Math.min(page * 20, pagination.total)} sur {pagination.total}{" "}
              produits
            </div>
          </>
        ) : (
          <div className="text-center py-16">
            <p className="text-xl text-gray-500">
              Aucun produit trouvé. Essayez une autre recherche.
            </p>
          </div>
        )}
      </div>
    )
  } catch (error) {
    console.error("Error loading catalog:", error)

    return (
      <div className="container mx-auto px-4 py-8">
        <div className="text-center py-16">
          <p className="text-xl text-red-600 mb-4">
            Erreur lors du chargement du catalogue
          </p>
          <p className="text-gray-600">
            Veuillez réessayer plus tard ou contacter le support.
          </p>
        </div>
      </div>
    )
  }
}
