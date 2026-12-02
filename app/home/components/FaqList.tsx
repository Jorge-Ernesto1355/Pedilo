'use client'

import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

const faqItems = [
    {
        question: '¿Cuánto cuesta Pedilo?',
        answer: 'Es gratis. Creas tu cuenta, armas tu menú y empiezas a recibir pedidos sin pagar nada.',
    },
    {
        question: '¿Mis clientes necesitan descargar una app?',
        answer: 'No. Abren tu enlace desde cualquier navegador, eligen sus productos y envían el pedido. No tienen que instalar nada.',
    },
    {
        question: '¿El pedido llega a mi WhatsApp?',
        answer: 'Sí. Pedilo prepara el pedido con los productos, cambios, cantidades, dirección y envío que tu cliente eligió, y lo manda a tu WhatsApp. También lo ves en tu panel.',
    },
    {
        question: '¿Pedilo pone a los repartidores?',
        answer: 'No. Trabajas con tus propios repartidores. Tú marcas tu ubicación, hasta cuántos kilómetros entregas y cuánto cobras por distancia; Pedilo calcula el envío y le manda la entrega a tu repartidor.',
    },
    {
        question: '¿Mi repartidor necesita una app o una cuenta?',
        answer: 'No. Recibe un enlace privado, lo abre en su celular, toma la entrega, ve el mapa y marca cuando va en camino y cuando la entregó.',
    },
    {
        question: '¿Cómo funciona la tarjeta de lealtad?',
        answer: 'Diseñas tu tarjeta, eliges cuántos sellos pide y el premio: un porcentaje, un monto fijo o un producto gratis. Le das un sello a tu cliente con cada pedido y le llega su tarjeta por WhatsApp. Cuando la completa, su premio se aplica al pagar.',
    },
    {
        question: '¿Puedo usarlo desde mi celular?',
        answer: 'Sí. Puedes crear tu menú y revisar pedidos desde el teléfono o la computadora que ya usas para tu negocio.',
    },
]

export default function FaqList() {
    const [openFaq, setOpenFaq] = useState<number | null>(0)

    return (
        <div className="divide-y divide-border border-y border-border">
            {faqItems.map((item, index) => {
                const isOpen = openFaq === index
                return (
                    <div key={item.question}>
                        <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setOpenFaq(isOpen ? null : index)}
                            className="flex min-h-16 w-full items-center justify-between gap-5 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                            <span>{item.question}</span>
                            <ChevronDown
                                className={`size-5 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            />
                        </button>
                        {isOpen && (
                            <p className="max-w-2xl pb-5 pr-8 text-sm leading-6 text-muted-foreground">
                                {item.answer}
                            </p>
                        )}
                    </div>
                )
            })}
        </div>
    )
}
