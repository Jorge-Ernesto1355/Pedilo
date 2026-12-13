import type { Metadata } from 'next'
import { IBM_Plex_Mono, Inter_Tight, Sora } from 'next/font/google'
import './globals.css'
import QueryProvider from '@/src/providers/QueryProvider'
import { NavigationProgress } from '@/components/NavigationProgress'
import { ButtonTooltips } from '@/app/components/ui/ButtonTooltips'
import { PressFeedback } from '@/app/components/ui/PressFeedback'

const interTight = Inter_Tight({
    variable: '--font-inter-tight',
    subsets: ['latin'],
    weight: ['400', '500', '600', '700'],
    display: 'swap',
})

const sora = Sora({
    variable: '--font-sora',
    subsets: ['latin'],
    weight: ['400', '500', '600', '700'],
    display: 'swap',
})

const ibmPlexMono = IBM_Plex_Mono({
    variable: '--font-ibm-plex-mono',
    subsets: ['latin'],
    weight: ['400', '500', '600'],
    display: 'swap',
    preload: false,
})

export const metadata: Metadata = {
    title: 'Pedilo',
    description: 'Recibe pedidos claros, directo en WhatsApp.',
}

/**
 * Solo en desarrollo, dentro del HTML (que siempre llega fresco): quita el service worker que
 * haya dejado un build de producción en este mismo origen. Ese worker sirve el JS de
 * /_next/static desde su copia, y en desarrollo esos archivos no cambian de nombre: sin esto los
 * cambios aparecen un instante (HTML nuevo) y desaparecen al hidratar con el JS viejo.
 */
const DEV_REMOVE_STALE_WORKER = `(function(){
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistrations().then(function (registrations) {
    var ours = registrations.filter(function (r) {
      return [r.active, r.waiting, r.installing].some(function (w) { return w && /\\/sw\\.js$/.test(w.scriptURL); });
    });
    if (!ours.length) return;
    return Promise.all(ours.map(function (r) { return r.unregister(); }))
      .then(function () { return window.caches ? caches.keys() : []; })
      .then(function (names) {
        return Promise.all(names.filter(function (n) { return n.indexOf('pedilo-') === 0; }).map(function (n) { return caches.delete(n); }));
      })
      .then(function () { if (navigator.serviceWorker.controller) location.reload(); });
  }).catch(function () {});
})();`

export default function RootLayout({ children }: LayoutProps<'/'>) {
    return (
        <html
            lang="es"
            className={`${interTight.variable} ${sora.variable} ${ibmPlexMono.variable} h-full antialiased`}
        >
            <body className="flex min-h-full flex-col bg-background text-foreground">
                {process.env.NODE_ENV !== 'production' && (
                    <script dangerouslySetInnerHTML={{ __html: DEV_REMOVE_STALE_WORKER }} />
                )}
                <a
                    href="#main-content"
                    className="sr-only z-[100] rounded-md bg-white px-4 py-3 text-sm font-bold text-[#12234A] focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20"
                >
                    Saltar al contenido principal
                </a>
                <div className="app-root relative flex min-h-screen flex-1 flex-col">
                    <div className="app-background" aria-hidden="true">
                        <span className="app-background-curve app-background-curve-top" />
                        <span className="app-background-curve app-background-curve-bottom" />
                    </div>
                    <div className="relative z-10 flex min-h-0 flex-1 flex-col">
                        <QueryProvider>
                            <NavigationProgress />
                            {children}
                        </QueryProvider>
                        <ButtonTooltips />
                        <PressFeedback />
                    </div>
                </div>
            </body>
        </html>
    )
}
