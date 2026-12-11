import type { Metadata } from "next"
import type { CSSProperties } from "react"
import "./globals.css"
import { AuthProvider } from "@/context/auth-context"
import { Toaster } from "@/components/ui/sonner"

const fontVariables = {
  "--font-sans": "'Geist', 'Inter', sans-serif",
  "--font-jakarta": "'Plus Jakarta Sans', sans-serif",
  "--font-montserrat": "'Montserrat', sans-serif",
  "--font-outfit": "'Outfit', sans-serif",
  "--font-inter": "'Inter', sans-serif",
  "--font-figtree": "'Figtree', sans-serif",
} as CSSProperties

export const metadata: Metadata = {
  title: "SharkConsig",
  description: "Sistema de Gestão de Crédito Consignado",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" className="font-sans" style={fontVariables} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800;900&family=Geist:wght@400;500;600;700&family=Inter:wght@500;600;700;800&family=Montserrat:wght@600;700;800;900&family=Outfit:wght@500;600;700;800;900&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.addEventListener('error', function(e) {
                var msg = (e && (e.message || '')) + '';
                if (/Loading chunk .* failed/i.test(msg) || /ChunkLoadError/i.test(msg)) {
                  var key = 'chunk_reload_lock';
                  if (!sessionStorage.getItem(key)) {
                    sessionStorage.setItem(key, '1');
                    window.location.reload();
                  }
                }
              });
            `
          }}
        />
      </head>
      <body className="antialiased" suppressHydrationWarning>
        <AuthProvider>
          {children}
        </AuthProvider>
        <Toaster />
      </body>
    </html>
  )
}
