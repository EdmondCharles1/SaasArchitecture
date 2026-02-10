import type { Metadata } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import "./globals.css"
import { ShoppingCart, User } from "lucide-react"
import Link from "next/link"
import { AuthProvider } from "@/lib/auth-context"
import { Header } from "@/components/layout/Header"

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

export const metadata: Metadata = {
  title: "TDS - Boutique en ligne",
  description: "Votre plateforme de commerce électronique en Haïti",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr-HT">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-50`}
      >
        <AuthProvider>
          <Header />

          {/* Main content */}
          <main className="min-h-screen">{children}</main>

          {/* Footer */}
          <footer className="bg-gray-900 text-white mt-16 py-8">
            <div className="container mx-auto px-4">
              <div className="grid md:grid-cols-4 gap-8 mb-8">
                <div>
                  <h3 className="font-bold text-lg mb-4">À propos</h3>
                  <p className="text-gray-400 text-sm">
                    TDS est votre plateforme de commerce électronique de confiance en Haïti.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold text-lg mb-4">Service Client</h3>
                  <ul className="space-y-2 text-gray-400 text-sm">
                    <li><a href="#" className="hover:text-white">Contact</a></li>
                    <li><a href="#" className="hover:text-white">FAQ</a></li>
                    <li><a href="#" className="hover:text-white">Retours</a></li>
                  </ul>
                </div>
                <div>
                  <h3 className="font-bold text-lg mb-4">Légal</h3>
                  <ul className="space-y-2 text-gray-400 text-sm">
                    <li><a href="#" className="hover:text-white">CGU</a></li>
                    <li><a href="#" className="hover:text-white">Confidentialité</a></li>
                    <li><a href="#" className="hover:text-white">Cookies</a></li>
                  </ul>
                </div>
                <div>
                  <h3 className="font-bold text-lg mb-4">Paiements</h3>
                  <p className="text-gray-400 text-sm">
                    Paiements sécurisés via MonCash
                  </p>
                </div>
              </div>

              <div className="border-t border-gray-800 pt-8 text-center text-gray-400 text-sm">
                <p>&copy; 2026 TDS. Tous droits réservés.</p>
              </div>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  )
}
