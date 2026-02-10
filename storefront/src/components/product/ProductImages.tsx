import Image from "next/image"

interface ProductImagesProps {
  images: (string | undefined)[]
  title: string
}

export function ProductImages({ images, title }: ProductImagesProps) {
  const mainImage = images?.[0] || "/placeholder.png"

  return (
    <div className="space-y-4">
      <div className="relative w-full aspect-square bg-gray-100 rounded-lg overflow-hidden">
        <Image
          src={mainImage}
          alt={title}
          fill
          className="object-cover"
          sizes="(max-width: 768px) 100vw, 50vw"
          priority
        />
      </div>

      {images.length > 1 && (
        <div className="grid grid-cols-4 gap-2">
          {images.map((image, index) => (
            <div
              key={index}
              className="relative w-full aspect-square bg-gray-100 rounded-lg overflow-hidden cursor-pointer hover:ring-2 hover:ring-blue-500"
            >
              <Image
                src={image || "/placeholder.png"}
                alt={`${title} - Image ${index + 1}`}
                fill
                className="object-cover"
                sizes="25vw"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
