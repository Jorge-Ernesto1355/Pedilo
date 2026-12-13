'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'

/** Mismo alto que la demostración ya cargada (medido): al aparecer, la página no salta. */
function Placeholder() {
    return (
        <div aria-hidden="true" className="flex h-[738px] flex-col sm:h-[768px]">
            <div className="grid grid-cols-4 gap-1.5 pr-12 pt-1.5">
                {[0, 1, 2, 3].map((index) => (
                    <span key={index} className="block h-1 rounded-full bg-[#dce5f3]" />
                ))}
            </div>
            <div className="mb-8 mt-24 flex-1 rounded-[24px] border border-[#dce5f3] bg-white" />
        </div>
    )
}

// El escáner trae sus animaciones (motion): se descarga solo cuando la sección está por verse.
const MenuScanDemoPlayer = dynamic(() => import('./MenuScanDemoPlayer'), {
    ssr: false,
    loading: Placeholder,
})

export default function MenuScanShowcase() {
    const ref = useRef<HTMLDivElement>(null)
    const [near, setNear] = useState(false)

    useEffect(() => {
        const node = ref.current
        if (!node || typeof IntersectionObserver === 'undefined') {
            setNear(true)
            return
        }
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry?.isIntersecting) return
                setNear(true)
                observer.disconnect()
            },
            { rootMargin: '600px 0px' },
        )
        observer.observe(node)
        return () => observer.disconnect()
    }, [])

    return (
        <div ref={ref} className="min-w-0">
            {near ? <MenuScanDemoPlayer /> : <Placeholder />}
        </div>
    )
}
