'use client'

import { useEffect, useState } from 'react'

// Preguntas sueltas que Pedilo le quita al negocio. Se tachan y se van escribiendo y borrando
// en la portada, como si alguien las tecleara en WhatsApp.
const questions = [
    '¿qué tienen hoy?',
    '¿tienen servicio?',
    '¿me pasas el menú?',
    '¿cuánto cuesta esa?',
    '¿me mandas fotos?',
    '¿llegan a mi casa?',
]

const TYPE_MS = 70 // por letra al escribir (con un poco de variación, como un dedo real)
const DELETE_MS = 32 // por letra al borrar
const HOLD_MS = 1900 // la pregunta completa se queda en pantalla
const NEXT_MS = 380 // pausa con el campo vacío antes de la siguiente

type Phase = 'holding' | 'deleting' | 'typing'

export default function RotatingQuestion() {
    const [index, setIndex] = useState(0)
    // La primera pregunta llega completa desde el servidor; después se borra y se escribe la siguiente.
    const [length, setLength] = useState(questions[0].length)
    const [phase, setPhase] = useState<Phase>('holding')
    const [moving, setMoving] = useState(false)

    useEffect(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)')
        const update = () => setMoving(!media.matches)
        update()
        media.addEventListener('change', update)
        return () => media.removeEventListener('change', update)
    }, [])

    useEffect(() => {
        if (!moving) return
        const full = questions[index].length
        let delay: number
        let step: () => void

        if (phase === 'holding') {
            delay = HOLD_MS
            step = () => setPhase('deleting')
        } else if (phase === 'deleting') {
            if (length > 0) {
                delay = DELETE_MS
                step = () => setLength(length - 1)
            } else {
                delay = NEXT_MS
                step = () => {
                    setIndex((index + 1) % questions.length)
                    setPhase('typing')
                }
            }
        } else if (length < full) {
            delay = TYPE_MS * (0.6 + Math.random() * 0.8)
            step = () => setLength(length + 1)
        } else {
            delay = 0
            step = () => setPhase('holding')
        }

        const timer = window.setTimeout(step, delay)
        return () => window.clearTimeout(timer)
    }, [moving, phase, length, index])

    const text = moving ? questions[index].slice(0, length) : questions[0]

    return (
        <span className="my-[0.12em] block whitespace-nowrap text-[0.66em] leading-[1.1] text-[#6f7c91]">
            <span className="sr-only">“{questions[0]}”</span>
            <span
                aria-hidden="true"
                className="line-through decoration-[#6f7c91] decoration-[0.06em]"
            >
                “{text}
                <span
                    className="home-caret"
                    data-blink={phase === 'holding' ? '' : undefined}
                    hidden={!moving}
                />
                ”
            </span>
        </span>
    )
}
