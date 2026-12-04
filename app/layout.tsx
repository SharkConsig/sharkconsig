import type { Metadata } from "next"
import { Geist, Plus_Jakarta_Sans, Montserrat, Outfit, Inter, Figtree } from "next/font/google"
import "./globals.css"
import { AuthProvider } from "@/context/auth-context"
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner"

const geist = Geist({subsets:['latin'],variable:'--font-sans'})
const plusJakarta = Plus_Jakarta_Sans({subsets:['latin'],weight:['500','600','700','800'],variable:'--font-jakarta'})
const montserrat = Montserrat({subsets:['latin'],weight:['600','700','800','900'],variable:'--font-montserrat'})
const outfit = Outfit({subsets:['latin'],weight:['500','600','700','800','900'],variable:'--font-outfit'})
const inter = Inter({subsets:['latin'],weight:['500','600','700','800'],variable:'--font-inter'})
const figtree = Figtree({subsets:['latin'],weight:['400','500','600','700','800','900'],variable:'--font-figtree'})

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
    <html lang="pt-BR" className={cn("font-sans", geist.variable, plusJakarta.variable, montserrat.variable, outfit.variable, inter.variable, figtree.variable)} suppressHydrationWarning>
      <head>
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
