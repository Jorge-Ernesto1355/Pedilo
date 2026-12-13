'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useFormContext, useFormState, useWatch } from 'react-hook-form'
import { ArrowRight, Check, LoaderCircle } from 'lucide-react'
import type { BusinessProfileValues } from '../business-profile/businessProfile.schema'
import {
    BUSINESS_SLUG_MAX_LENGTH,
    normalizeSlugInput,
    suggestSlug,
} from '../business-profile/businessSlug'
import { AssistantBot } from './AssistantBot'

type Question = 'name' | 'slug' | 'location' | 'hours'
type Step = 'welcome' | Question | 'review'

const QUESTIONS: Question[] = ['name', 'slug', 'location', 'hours']
const FIELD: Record<Question, keyof BusinessProfileValues> = {
    name: 'businessName',
    slug: 'slug',
    location: 'location',
    hours: 'businessHours',
}
const FORM_FIELD_ID: Record<Question, string> = {
    name: 'businessName',
    slug: 'slug',
    location: 'location',
    hours: 'business-hours',
}
const validateOptions = { shouldDirty: true, shouldValidate: true } as const

type CreateBusinessGuideProps = {
    /** Envía el formulario (el mismo «Crear mi negocio» de la izquierda). */
    onCreate: () => void
    isCreating: boolean
    /** Logo o portada aún se están revisando: crear ahora los dejaría fuera. */
    isPreparingImages?: boolean
    /** Nombre del negocio recién creado: la guía lo confirma y pasa a los primeros pasos. */
    createdName: string | null
    onContinue: () => void
}

/**
 * Primera etapa: el asistente ayuda a registrar el negocio. Pregunta un dato a la vez y lo escribe
 * en el mismo formulario (mismas validaciones, mismo guardado): no es otro sistema de creación.
 * Lo que ya está contestado (aquí o en el formulario) no se vuelve a preguntar.
 */
export function CreateBusinessGuide({
    onCreate,
    isCreating,
    isPreparingImages = false,
    createdName,
    onContinue,
}: CreateBusinessGuideProps) {
    const { control, setValue, getValues, trigger } = useFormContext<BusinessProfileValues>()
    const values = useWatch({ control }) as BusinessProfileValues
    // Suscripción propia: la guía se actualiza con cada error aunque el padre no se vuelva a pintar.
    const { errors, dirtyFields, submitCount } = useFormState({ control })
    const [open, setOpen] = useState(true)
    const [step, setStep] = useState<Step>('welcome')
    const [answered, setAnswered] = useState<Record<Question, boolean>>({
        name: false,
        slug: false,
        location: false,
        hours: false,
    })
    // Al corregir desde el resumen, se vuelve al resumen en vez de seguir preguntando.
    const [fromReview, setFromReview] = useState(false)
    const handledError = useRef('')

    const hasValue = (question: Question) => {
        if (question === 'name') return Boolean(values.businessName?.trim())
        // Un enlace sugerido desde el nombre se confirma; uno escrito a mano ya está contestado.
        if (question === 'slug')
            return (
                Boolean(values.slug?.trim()) &&
                values.slug !== suggestSlug(values.businessName ?? '')
            )
        if (question === 'location') return Boolean(values.location?.trim())
        return Boolean(dirtyFields.businessHours)
    }
    const isAnswered = (question: Question) =>
        !errors[FIELD[question]] && (answered[question] || hasValue(question))

    function firstOpenQuestion(after: Step) {
        const start = after === 'welcome' ? 0 : QUESTIONS.indexOf(after as Question) + 1
        return QUESTIONS.slice(start).find((question) => !isAnswered(question)) ?? 'review'
    }

    // Tras intentar crear: si el formulario o el servidor marcaron un error (p. ej. la URL ya está
    // ocupada), se vuelve a esa pregunta para corregirla ahí mismo (una vez por error).
    const invalidQuestion = QUESTIONS.find((question) => errors[FIELD[question]])
    const invalidMessage = invalidQuestion ? errors[FIELD[invalidQuestion]]?.message : undefined
    useEffect(() => {
        if (isCreating || submitCount === 0 || !invalidQuestion) return
        const key = `${submitCount}:${invalidQuestion}:${invalidMessage ?? ''}`
        if (handledError.current === key) return
        handledError.current = key
        setStep(invalidQuestion)
        setFromReview(true)
        setOpen(true)
    }, [invalidMessage, invalidQuestion, isCreating, submitCount])

    async function answer(question: Question) {
        const valid = await trigger(FIELD[question])
        if (!valid) return
        setAnswered((current) => ({ ...current, [question]: true }))
        if (fromReview) {
            setFromReview(false)
            setStep('review')
            return
        }
        setStep(firstOpenQuestion(question))
    }

    function correct(question: Question) {
        setFromReview(true)
        setStep(question)
    }

    function setName(name: string) {
        const previous = getValues('businessName')
        const slug = getValues('slug')
        setValue('businessName', name, validateOptions)
        // La URL sigue al nombre mientras la persona no haya escrito una propia.
        if (!slug || slug === suggestSlug(previous))
            setValue('slug', suggestSlug(name), validateOptions)
    }

    function showInForm(question: Question) {
        const field = document.getElementById(FORM_FIELD_ID[question])
        field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        field?.focus({ preventScroll: true })
    }

    // Recién creado: confirma y pasa sola a la configuración inicial (con botón para no esperar).
    useEffect(() => {
        if (!createdName) return
        // eslint-disable-next-line react-hooks/set-state-in-effect -- se muestra la confirmación
        setOpen(true)
        const timer = window.setTimeout(onContinue, 3500)
        return () => window.clearTimeout(timer)
    }, [createdName, onContinue])

    const questionNumber =
        step === 'welcome' || step === 'review' ? null : QUESTIONS.indexOf(step) + 1

    return (
        <AssistantBot label="Guía para crear tu negocio" open={open} onOpenChange={setOpen}>
            {createdName ? (
                <div role="status" aria-live="polite">
                    <Eyebrow>Negocio creado</Eyebrow>
                    <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#10224A]">
                        ¡Listo! «{createdName}» ya está en Pedilo. 🎉
                    </p>
                    <p className="mt-2 text-sm leading-6 text-[#52627B]">
                        Ahora lo dejamos listo para recibir pedidos: tu WhatsApp, tu menú y tu
                        enlace. Te llevo en un momento.
                    </p>
                    <PrimaryButton onClick={onContinue}>
                        Continuar
                        <ArrowRight aria-hidden="true" className="size-4" />
                    </PrimaryButton>
                </div>
            ) : (
                <div aria-live="polite">
                    <div className="flex items-center justify-between gap-3">
                        <Eyebrow>Registra tu negocio</Eyebrow>
                        {questionNumber && (
                            <span className="text-[11px] font-semibold tabular-nums text-[#8996A9]">
                                {questionNumber} de {QUESTIONS.length}
                            </span>
                        )}
                    </div>

                    {step === 'welcome' && (
                        <>
                            <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#10224A]">
                                ¡Hola! Soy tu guía en Pedilo. 👋
                            </p>
                            <p className="mt-2 text-sm leading-6 text-[#52627B]">
                                Para recibir pedidos, primero registramos tu negocio. Te pediré 4
                                datos: nombre, enlace, ubicación (opcional) y horario. Toma un par
                                de minutos.
                            </p>
                            <p className="mt-2 text-xs leading-5 text-[#7A879A]">
                                Puedes contestar aquí o en el formulario: es lo mismo.
                            </p>
                            <PrimaryButton onClick={() => setStep(firstOpenQuestion('welcome'))}>
                                Empezar
                                <ArrowRight aria-hidden="true" className="size-4" />
                            </PrimaryButton>
                        </>
                    )}

                    {step === 'name' && (
                        <QuestionBlock
                            question="¿Cómo se llama tu negocio?"
                            hint="Así lo verán tus clientes en tu menú."
                            error={errors.businessName?.message}
                            onNext={() => void answer('name')}
                        >
                            <GuideInput
                                id="guide-name"
                                label="Nombre del negocio"
                                value={values.businessName ?? ''}
                                placeholder="Ej. Taquería El Güero"
                                autoComplete="organization"
                                invalid={Boolean(errors.businessName)}
                                onChange={setName}
                                onEnter={() => void answer('name')}
                            />
                        </QuestionBlock>
                    )}

                    {step === 'slug' && (
                        <QuestionBlock
                            question="Este será el enlace de tu menú"
                            hint="Lo armé con tu nombre. Puedes dejarlo así o cambiarlo: solo minúsculas, números y guiones."
                            error={errors.slug?.message}
                            onNext={() => void answer('slug')}
                        >
                            <div
                                className={`mt-3 flex items-center overflow-hidden rounded-xl border bg-white focus-within:ring-4 focus-within:ring-[#2451C5]/10 ${errors.slug ? 'border-[#E5484D]' : 'border-[#D7E1EF] focus-within:border-[#2451C5]'}`}
                            >
                                <span className="shrink-0 pl-3 text-sm text-[#8996A9]">
                                    {typeof window === 'undefined' ? '' : window.location.host}/
                                </span>
                                <input
                                    id="guide-slug"
                                    aria-label="Enlace del negocio"
                                    value={values.slug ?? ''}
                                    autoComplete="off"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    inputMode="url"
                                    maxLength={BUSINESS_SLUG_MAX_LENGTH}
                                    aria-invalid={Boolean(errors.slug) || undefined}
                                    onChange={(event) =>
                                        setValue(
                                            'slug',
                                            normalizeSlugInput(event.target.value),
                                            validateOptions,
                                        )
                                    }
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter') void answer('slug')
                                    }}
                                    className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 text-sm text-[#12234A] outline-none"
                                />
                            </div>
                        </QuestionBlock>
                    )}

                    {step === 'location' && (
                        <QuestionBlock
                            question="¿Dónde está tu negocio?"
                            hint="Opcional. Ayuda a tus clientes a encontrarte. Puedes marcar el punto exacto en el mapa del formulario."
                            error={errors.location?.message}
                            onNext={() => void answer('location')}
                            secondary={
                                !values.location?.trim() && (
                                    <SecondaryButton
                                        onClick={() => {
                                            setAnswered((current) => ({
                                                ...current,
                                                location: true,
                                            }))
                                            setStep(
                                                fromReview
                                                    ? 'review'
                                                    : firstOpenQuestion('location'),
                                            )
                                            setFromReview(false)
                                        }}
                                    >
                                        Omitir
                                    </SecondaryButton>
                                )
                            }
                        >
                            <GuideInput
                                id="guide-location"
                                label="Ubicación"
                                value={values.location ?? ''}
                                placeholder="Ej. Av. Obregón 120, Culiacán"
                                autoComplete="street-address"
                                invalid={Boolean(errors.location)}
                                onChange={(location) =>
                                    setValue('location', location, validateOptions)
                                }
                                onEnter={() => void answer('location')}
                            />
                        </QuestionBlock>
                    )}

                    {step === 'hours' && (
                        <QuestionBlock
                            question="¿Este es tu horario?"
                            hint="Tus clientes verán cuándo pueden pedir. Lo puedes cambiar en el formulario."
                            error={
                                errors.businessHours?.days?.message ??
                                errors.businessHours?.closeTime?.message
                            }
                            nextLabel="Sí, es correcto"
                            onNext={() => void answer('hours')}
                            secondary={
                                <SecondaryButton onClick={() => showInForm('hours')}>
                                    Cambiar horario
                                </SecondaryButton>
                            }
                        >
                            <p className="mt-3 rounded-xl border border-[#E3EAF4] bg-[#F8FAFE] px-3 py-2.5 text-sm font-semibold text-[#243556]">
                                {formatHours(values.businessHours)}
                            </p>
                        </QuestionBlock>
                    )}

                    {step === 'review' && (
                        <>
                            <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#10224A]">
                                Revisa que todo esté bien
                            </p>
                            <dl className="mt-3 divide-y divide-[#EEF2F8] rounded-xl border border-[#E3EAF4]">
                                <ReviewRow
                                    term="Nombre"
                                    value={values.businessName?.trim()}
                                    error={errors.businessName?.message}
                                    onCorrect={() => correct('name')}
                                />
                                <ReviewRow
                                    term="Enlace"
                                    value={values.slug ? `/${values.slug}` : ''}
                                    error={errors.slug?.message}
                                    onCorrect={() => correct('slug')}
                                />
                                <ReviewRow
                                    term="Ubicación"
                                    value={values.location?.trim()}
                                    optional
                                    error={errors.location?.message}
                                    onCorrect={() => correct('location')}
                                />
                                <ReviewRow
                                    term="Horario"
                                    value={formatHours(values.businessHours)}
                                    error={errors.businessHours?.days?.message}
                                    onCorrect={() => correct('hours')}
                                />
                            </dl>
                            <PrimaryButton
                                onClick={onCreate}
                                disabled={isCreating || isPreparingImages}
                            >
                                {isCreating || isPreparingImages ? (
                                    <>
                                        <LoaderCircle
                                            aria-hidden="true"
                                            className="size-4 animate-spin motion-reduce:animate-none"
                                        />
                                        {isCreating
                                            ? 'Creando tu negocio…'
                                            : 'Preparando imágenes…'}
                                    </>
                                ) : (
                                    <>
                                        <Check aria-hidden="true" className="size-4" />
                                        Crear mi negocio
                                    </>
                                )}
                            </PrimaryButton>
                        </>
                    )}
                </div>
            )}
        </AssistantBot>
    )
}

function Eyebrow({ children }: { children: ReactNode }) {
    return (
        <p className="text-[11px] font-bold uppercase tracking-[.14em] text-[#2451C5]">
            {children}
        </p>
    )
}

function QuestionBlock({
    question,
    hint,
    error,
    nextLabel = 'Siguiente',
    onNext,
    secondary,
    children,
}: {
    question: string
    hint: string
    error?: string
    nextLabel?: string
    onNext: () => void
    secondary?: ReactNode
    children: ReactNode
}) {
    return (
        <>
            <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#10224A]">{question}</p>
            <p className="mt-1 text-xs leading-5 text-[#7A879A]">{hint}</p>
            {children}
            {error && (
                <p role="alert" className="mt-1.5 text-xs text-[#B42318]">
                    {error}
                </p>
            )}
            <div className="mt-3 flex gap-2">
                {secondary}
                <PrimaryButton onClick={onNext} inline>
                    {nextLabel}
                    <ArrowRight aria-hidden="true" className="size-4" />
                </PrimaryButton>
            </div>
        </>
    )
}

function GuideInput({
    id,
    label,
    value,
    placeholder,
    autoComplete,
    invalid,
    onChange,
    onEnter,
}: {
    id: string
    label: string
    value: string
    placeholder: string
    autoComplete: string
    invalid: boolean
    onChange: (value: string) => void
    onEnter: () => void
}) {
    return (
        <input
            id={id}
            aria-label={label}
            value={value}
            placeholder={placeholder}
            autoComplete={autoComplete}
            aria-invalid={invalid || undefined}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
                if (event.key === 'Enter') onEnter()
            }}
            className={`mt-3 w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-[#12234A] outline-none transition placeholder:text-[#A0ACBD] focus:ring-4 focus:ring-[#2451C5]/10 ${invalid ? 'border-[#E5484D]' : 'border-[#D7E1EF] focus:border-[#2451C5]'}`}
        />
    )
}

function ReviewRow({
    term,
    value,
    optional = false,
    error,
    onCorrect,
}: {
    term: string
    value?: string
    optional?: boolean
    error?: string
    onCorrect: () => void
}) {
    const missing = !value && !optional
    return (
        <div className="flex items-start gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
                <dt className="text-[11px] font-semibold text-[#8996A9]">{term}</dt>
                <dd
                    className={`mt-0.5 break-words text-sm ${error || missing ? 'font-semibold text-[#B42318]' : value ? 'font-semibold text-[#243556]' : 'text-[#8996A9]'}`}
                >
                    {error ?? (value || (optional ? 'Sin agregar (opcional)' : 'Falta'))}
                </dd>
            </div>
            <button
                type="button"
                onClick={onCorrect}
                aria-label={`Corregir ${term.toLowerCase()}`}
                className="shrink-0 rounded-md px-1.5 py-1 text-xs font-bold text-[#2451C5] transition hover:bg-[#F4F7FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]/30"
            >
                {value ? 'Corregir' : 'Agregar'}
            </button>
        </div>
    )
}

function PrimaryButton({
    children,
    onClick,
    disabled,
    inline = false,
}: {
    children: ReactNode
    onClick: () => void
    disabled?: boolean
    inline?: boolean
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-busy={disabled || undefined}
            className={`${inline ? 'flex-1' : 'mt-3.5 w-full'} inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-3 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 disabled:cursor-wait disabled:opacity-70`}
        >
            {children}
        </button>
    )
}

function SecondaryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-[#C9D7EA] bg-white px-3 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
        >
            {children}
        </button>
    )
}

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

/** «Lun a Sáb, de 09:00 a 19:00» (o los días sueltos si no son seguidos). */
export function formatHours(hours: BusinessProfileValues['businessHours'] | undefined) {
    if (!hours) return 'Sin horario'
    const days = [...hours.days]
        .filter((day) => day.enabled)
        .sort((a, b) => DAY_ORDER.indexOf(a.key) - DAY_ORDER.indexOf(b.key))
    if (days.length === 0) return 'Sin días abiertos'
    const consecutive = days.every(
        (day, index) =>
            index === 0 ||
            DAY_ORDER.indexOf(day.key) === DAY_ORDER.indexOf(days[index - 1]!.key) + 1,
    )
    const dayText =
        days.length === 7
            ? 'Todos los días'
            : consecutive && days.length > 2
              ? `${days[0]!.label} a ${days[days.length - 1]!.label}`
              : days.map((day) => day.label).join(', ')
    return `${dayText}, de ${hours.openTime} a ${hours.closeTime}`
}
