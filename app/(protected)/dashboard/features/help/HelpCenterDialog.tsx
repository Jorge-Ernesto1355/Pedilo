'use client'

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, ArrowRight, ChevronRight, Search, X } from 'lucide-react'
import posthog from 'posthog-js'
import helpData from './helpArticles.json'
import {
    buildHelpIndex,
    highlightParts,
    searchHelp,
    type HelpArticle,
    type HelpIndex,
} from './helpSearch'

const articles = helpData.articles as HelpArticle[]
const categories = helpData.categories as Record<string, string>
const articlesById = new Map(articles.map((article) => [article.id, article]))
const popularArticles = articles
    .filter((article) => article.popular)
    .sort((a, b) => (a.popular ?? 0) - (b.popular ?? 0))
const categoryCounts = Object.keys(categories).map((key) => ({
    key,
    label: categories[key],
    count: articles.filter((article) => article.category === key).length,
}))

// El índice se arma la primera vez que se abre la ayuda, no al cargar el panel.
let helpIndex: HelpIndex | null = null
const getHelpIndex = () => (helpIndex ??= buildHelpIndex(articles, categories))

const EASE_OUT = [0.22, 1, 0.36, 1] as const

type Source = 'search' | 'popular' | 'category' | 'related'

export default function HelpCenterDialog({
    open,
    initialQuery,
    onClose,
}: {
    open: boolean
    initialQuery: string
    onClose: () => void
}) {
    const reduceMotion = useReducedMotion()
    const titleId = useId()
    const listId = useId()
    const inputRef = useRef<HTMLInputElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const bodyRef = useRef<HTMLDivElement>(null)
    const [query, setQuery] = useState(initialQuery)
    const [category, setCategory] = useState<string | null>(null)
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [preferredActiveId, setPreferredActiveId] = useState<string | null>(null)
    // Hacia dónde se desliza la vista: 1 al abrir una respuesta, -1 al volver.
    const [direction, setDirection] = useState(1)

    const deferredQuery = useDeferredValue(query)
    const trimmedQuery = deferredQuery.trim()
    const search = useMemo(() => searchHelp(getHelpIndex(), deferredQuery), [deferredQuery])
    const selected = selectedId ? (articlesById.get(selectedId) ?? null) : null

    const listMode = trimmedQuery ? 'search' : category ? 'category' : 'popular'
    const list =
        listMode === 'search'
            ? search.results.map((result) => result.article)
            : listMode === 'category'
              ? articles.filter((article) => article.category === category)
              : popularArticles
    const activeId = list.some((article) => article.id === preferredActiveId)
        ? preferredActiveId
        : (list[0]?.id ?? null)

    const onCloseRef = useRef(onClose)
    useEffect(() => {
        onCloseRef.current = onClose
    })

    useEffect(() => {
        if (!open) return
        const { body } = document
        const previousOverflow = body.style.overflow
        const previousPadding = body.style.paddingRight
        // Con barras de scroll clásicas (Windows, macOS con mouse), ocultarla ensancha la página y
        // la barra de navegación salta. Se compensa con su mismo ancho mientras el modal está abierto.
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
        if (scrollbarWidth > 0) {
            const padding = parseFloat(getComputedStyle(body).paddingRight) || 0
            body.style.paddingRight = `${padding + scrollbarWidth}px`
        }
        body.style.overflow = 'hidden'
        const frame = requestAnimationFrame(() => {
            inputRef.current?.focus()
            inputRef.current?.select()
        })
        return () => {
            cancelAnimationFrame(frame)
            body.style.overflow = previousOverflow
            body.style.paddingRight = previousPadding
        }
    }, [open])

    function openArticle(article: HelpArticle, source: Source) {
        setDirection(1)
        setSelectedId(article.id)
        bodyRef.current?.scrollTo({ top: 0 })
        posthog.capture('help_article_opened', { article_id: article.id, source })
    }

    function goBack() {
        setDirection(-1)
        setSelectedId(null)
        inputRef.current?.focus()
    }

    function moveActive(step: number) {
        if (list.length === 0) return
        const current = list.findIndex((article) => article.id === activeId)
        const next = list[(current + step + list.length) % list.length]
        setPreferredActiveId(next.id)
        requestAnimationFrame(() =>
            document.getElementById(`${listId}-${next.id}`)?.scrollIntoView({ block: 'nearest' }),
        )
    }

    function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
        if (event.key === 'Escape') {
            event.preventDefault()
            if (selected) goBack()
            else onClose()
            return
        }
        if (event.key === 'Tab') {
            // Mantiene el foco dentro de la ayuda mientras está abierta.
            const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled])',
            )
            if (!focusable?.length) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
            }
            return
        }
        if (selected || event.target !== inputRef.current) return
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            moveActive(event.key === 'ArrowDown' ? 1 : -1)
        } else if (event.key === 'Enter') {
            const article = list.find((item) => item.id === activeId)
            if (article) {
                event.preventDefault()
                openArticle(article, listMode === 'search' ? 'search' : listMode)
            }
        }
    }

    const viewVariants = {
        enter: (dir: number) => (reduceMotion ? { opacity: 0 } : { opacity: 0, x: 18 * dir }),
        center: { opacity: 1, x: 0, transition: { duration: 0.22, ease: EASE_OUT } },
        exit: (dir: number) =>
            reduceMotion
                ? { opacity: 0, transition: { duration: 0.08 } }
                : {
                      opacity: 0,
                      x: -14 * dir,
                      transition: { duration: 0.12, ease: 'easeIn' as const },
                  },
    }

    const dialog = (
        <AnimatePresence>
            {open && (
                <div key="help" className="fixed inset-0 z-[10000]" onKeyDown={handleKeyDown}>
                    <motion.div
                        key="backdrop"
                        aria-hidden="true"
                        className="absolute inset-0 bg-[#12234A]/30"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1, transition: { duration: 0.2 } }}
                        exit={{ opacity: 0, transition: { duration: 0.16 } }}
                        onClick={onClose}
                    />
                    <motion.div
                        key="panel"
                        ref={panelRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        initial={
                            reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.98 }
                        }
                        animate={{
                            opacity: 1,
                            y: 0,
                            scale: 1,
                            transition: { duration: 0.26, ease: EASE_OUT },
                        }}
                        exit={
                            reduceMotion
                                ? { opacity: 0, transition: { duration: 0.1 } }
                                : {
                                      opacity: 0,
                                      y: -8,
                                      scale: 0.985,
                                      transition: { duration: 0.15, ease: 'easeIn' },
                                  }
                        }
                        className="absolute inset-x-2 top-2 bottom-2 flex flex-col overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_24px_60px_rgb(18_35_74_/_0.22)] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-[9vh] sm:w-[min(680px,calc(100vw-48px))] sm:-translate-x-1/2"
                    >
                        <h2 id={titleId} className="sr-only">
                            Centro de ayuda
                        </h2>
                        <div className="flex items-center gap-3 border-b border-[#E8EEF6] px-4 sm:px-5">
                            <Search className="size-5 shrink-0 text-[#2451C5]" aria-hidden="true" />
                            <input
                                ref={inputRef}
                                value={query}
                                onChange={(event) => {
                                    setQuery(event.target.value)
                                    if (selected) {
                                        setDirection(-1)
                                        setSelectedId(null)
                                    }
                                }}
                                placeholder="¿Qué quieres saber?"
                                aria-label="Busca en la ayuda"
                                aria-controls={listId}
                                aria-activedescendant={
                                    !selected && activeId ? `${listId}-${activeId}` : undefined
                                }
                                role="combobox"
                                aria-expanded={!selected}
                                autoComplete="off"
                                spellCheck={false}
                                enterKeyHint="search"
                                className="h-16 min-w-0 flex-1 bg-transparent text-[17px] font-medium text-[#12234A] outline-none placeholder:font-normal placeholder:text-[#8996A9]"
                            />
                            <AnimatePresence initial={false}>
                                {query && (
                                    <motion.button
                                        key="clear"
                                        type="button"
                                        initial={{ opacity: 0, scale: 0.8 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.8 }}
                                        transition={{ duration: 0.14 }}
                                        onClick={() => {
                                            setQuery('')
                                            setSelectedId(null)
                                            inputRef.current?.focus()
                                        }}
                                        className="rounded-md px-2 py-1 text-xs font-semibold text-[#65738A] hover:bg-[#F5F8FC] hover:text-[#1E40AF]"
                                    >
                                        Borrar
                                    </motion.button>
                                )}
                            </AnimatePresence>
                            <button
                                data-tooltip="Cierra la ayuda"
                                type="button"
                                onClick={onClose}
                                aria-label="Cerrar ayuda"
                                className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-[#65738A] transition hover:bg-[#F5F8FC] hover:text-[#12234A]"
                            >
                                <X className="size-[18px]" />
                            </button>
                        </div>

                        <div
                            ref={bodyRef}
                            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain sm:h-[min(480px,62vh)] sm:flex-none"
                        >
                            <AnimatePresence mode="wait" initial={false} custom={direction}>
                                {selected ? (
                                    <motion.div
                                        key={`article-${selected.id}`}
                                        custom={direction}
                                        variants={viewVariants}
                                        initial="enter"
                                        animate="center"
                                        exit="exit"
                                    >
                                        <ArticleView
                                            article={selected}
                                            reduceMotion={Boolean(reduceMotion)}
                                            onBack={goBack}
                                            onOpenRelated={(article) =>
                                                openArticle(article, 'related')
                                            }
                                            onNavigate={onClose}
                                        />
                                    </motion.div>
                                ) : (
                                    <motion.div
                                        key="list"
                                        custom={direction}
                                        variants={viewVariants}
                                        initial="enter"
                                        animate="center"
                                        exit="exit"
                                        className="px-2 py-3 sm:px-3"
                                    >
                                        <ListView
                                            listId={listId}
                                            mode={listMode}
                                            query={trimmedQuery}
                                            list={list}
                                            matchedTerms={search.matchedTerms}
                                            activeId={activeId}
                                            category={category}
                                            reduceMotion={Boolean(reduceMotion)}
                                            onHover={setPreferredActiveId}
                                            onOpen={(article) =>
                                                openArticle(
                                                    article,
                                                    listMode === 'search' ? 'search' : listMode,
                                                )
                                            }
                                            onCategory={(key) => {
                                                setCategory(key)
                                                bodyRef.current?.scrollTo({ top: 0 })
                                            }}
                                        />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        <div className="hidden items-center justify-between gap-4 border-t border-[#E8EEF6] bg-[#FBFCFE] px-5 py-2.5 text-[11px] text-[#8996A9] sm:flex">
                            <span className="flex items-center gap-3">
                                <KeyHint keys={['↑', '↓']} label="moverte" />
                                <KeyHint keys={['Enter']} label="abrir" />
                                <KeyHint keys={['Esc']} label={selected ? 'volver' : 'cerrar'} />
                            </span>
                            <span>{articles.length} preguntas respondidas</span>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )

    return typeof document === 'undefined' ? null : createPortal(dialog, document.body)
}

function KeyHint({ keys, label }: { keys: string[]; label: string }) {
    return (
        <span className="flex items-center gap-1">
            {keys.map((key) => (
                <kbd
                    key={key}
                    className="rounded border border-[#DCE5F3] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#65738A]"
                >
                    {key}
                </kbd>
            ))}
            <span className="ml-0.5">{label}</span>
        </span>
    )
}

function ListView({
    listId,
    mode,
    query,
    list,
    matchedTerms,
    activeId,
    category,
    reduceMotion,
    onHover,
    onOpen,
    onCategory,
}: {
    listId: string
    mode: 'search' | 'category' | 'popular'
    query: string
    list: HelpArticle[]
    matchedTerms: Set<string>
    activeId: string | null
    category: string | null
    reduceMotion: boolean
    onHover: (id: string) => void
    onOpen: (article: HelpArticle) => void
    onCategory: (key: string | null) => void
}) {
    const heading =
        mode === 'search'
            ? list.length > 0
                ? `${list.length} ${list.length === 1 ? 'respuesta' : 'respuestas'}`
                : null
            : mode === 'category'
              ? (categories[category ?? ''] ?? '')
              : 'Preguntas frecuentes'

    return (
        <>
            <div className="flex min-h-7 items-center justify-between px-3 pb-1">
                {heading && <p className="text-xs font-semibold text-[#65738A]">{heading}</p>}
                {mode === 'category' && (
                    <button
                        type="button"
                        onClick={() => onCategory(null)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#2451C5] hover:text-[#1E40AF]"
                    >
                        <ArrowLeft className="size-3.5" />
                        Todas las preguntas
                    </button>
                )}
            </div>

            {mode === 'search' && list.length === 0 ? (
                <EmptyResults query={query} onOpen={onOpen} />
            ) : (
                <ul id={listId} role="listbox" aria-label="Preguntas" className="relative">
                    <AnimatePresence initial={false} mode="popLayout">
                        {list.map((article) => {
                            const active = article.id === activeId
                            return (
                                <motion.li
                                    key={article.id}
                                    layout={reduceMotion ? false : 'position'}
                                    initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, transition: { duration: 0.1 } }}
                                    transition={{ duration: 0.2, ease: EASE_OUT }}
                                    id={`${listId}-${article.id}`}
                                    role="option"
                                    aria-selected={active}
                                >
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onMouseMove={() => onHover(article.id)}
                                        onClick={() => onOpen(article)}
                                        className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                                            active ? 'bg-[#F0F4FC]' : ''
                                        }`}
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[15px] font-semibold leading-6 text-[#12234A]">
                                                {mode === 'search'
                                                    ? highlightParts(
                                                          article.question,
                                                          matchedTerms,
                                                      ).map((part, i) =>
                                                          part.hit ? (
                                                              <mark
                                                                  key={i}
                                                                  className="rounded-sm bg-[#E3EBFF] text-[#1E40AF]"
                                                              >
                                                                  {part.text}
                                                              </mark>
                                                          ) : (
                                                              <span key={i}>{part.text}</span>
                                                          ),
                                                      )
                                                    : article.question}
                                            </span>
                                            <span className="mt-0.5 block truncate text-[13px] text-[#65738A]">
                                                {mode === 'category'
                                                    ? article.summary
                                                    : article.path
                                                          .map((crumb) => crumb.label)
                                                          .join(' › ')}
                                            </span>
                                        </span>
                                        <ChevronRight
                                            className={`size-4 shrink-0 transition ${
                                                active
                                                    ? 'translate-x-0.5 text-[#2451C5]'
                                                    : 'text-[#B5C2D6]'
                                            }`}
                                        />
                                    </button>
                                </motion.li>
                            )
                        })}
                    </AnimatePresence>
                </ul>
            )}

            {mode === 'popular' && (
                <div className="mt-4 border-t border-[#E8EEF6] px-3 pt-4">
                    <p className="text-xs font-semibold text-[#65738A]">Por tema</p>
                    <div className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-3">
                        {categoryCounts.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                onClick={() => onCategory(item.key)}
                                className="flex items-baseline justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-[#243556] transition hover:bg-[#F5F8FC] hover:text-[#1E40AF]"
                            >
                                <span className="truncate">{item.label}</span>
                                <span className="font-mono text-xs font-medium text-[#8996A9]">
                                    {item.count}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </>
    )
}

function EmptyResults({
    query,
    onOpen,
}: {
    query: string
    onOpen: (article: HelpArticle) => void
}) {
    return (
        <div className="px-3 pb-2 pt-3">
            <p className="font-display text-xl tracking-[-.03em] text-[#12234A]">
                No encontramos «{query}»
            </p>
            <p className="mt-1 text-sm leading-6 text-[#65738A]">
                Prueba con otras palabras, como «crear producto» o «cobrar mesa».
            </p>
            <p className="mt-5 text-xs font-semibold text-[#65738A]">Quizá te sirva</p>
            <ul className="mt-1">
                {popularArticles.slice(0, 4).map((article) => (
                    <li key={article.id}>
                        <button
                            type="button"
                            onClick={() => onOpen(article)}
                            className="flex w-full items-center justify-between gap-3 rounded-lg py-2 text-left text-sm font-semibold text-[#243556] hover:text-[#1E40AF]"
                        >
                            {article.question}
                            <ChevronRight className="size-4 shrink-0 text-[#B5C2D6]" />
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    )
}

function ArticleView({
    article,
    reduceMotion,
    onBack,
    onOpenRelated,
    onNavigate,
}: {
    article: HelpArticle
    reduceMotion: boolean
    onBack: () => void
    onOpenRelated: (article: HelpArticle) => void
    onNavigate: () => void
}) {
    const related = (article.related ?? [])
        .map((id) => articlesById.get(id))
        .filter((item): item is HelpArticle => Boolean(item))

    return (
        <article className="px-5 pb-6 pt-4 sm:px-7">
            <div className="flex items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={onBack}
                    className="-ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-[#2451C5] transition hover:bg-[#F5F8FC] hover:text-[#1E40AF]"
                >
                    <ArrowLeft className="size-4" />
                    Volver
                </button>
                <span className="text-xs font-semibold text-[#8996A9]">
                    {categories[article.category]}
                </span>
            </div>

            <h3 className="mt-3 font-display text-[1.55rem] leading-tight tracking-[-.04em] text-[#12234A] sm:text-[1.75rem]">
                {article.question}
            </h3>
            <p className="mt-2 text-[15px] leading-7 text-[#4A5878]">{article.summary}</p>

            <nav
                aria-label="Dónde está"
                className="mt-4 rounded-xl border border-[#E3EAF5] bg-[#F8FAFE] px-3.5 py-2.5"
            >
                <p className="text-[11px] font-semibold text-[#8996A9]">Dónde está</p>
                <ol className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-semibold text-[#243556]">
                    {article.path.map((crumb, index) => (
                        <li key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
                            {index > 0 && (
                                <ChevronRight
                                    className="size-3.5 text-[#B5C2D6]"
                                    aria-hidden="true"
                                />
                            )}
                            {crumb.href ? (
                                <Link
                                    href={crumb.href}
                                    prefetch={false}
                                    onClick={onNavigate}
                                    className="text-[#2451C5] underline decoration-[#2451C5]/30 underline-offset-4 hover:decoration-[#2451C5]"
                                >
                                    {crumb.label}
                                </Link>
                            ) : (
                                <span>{crumb.label}</span>
                            )}
                        </li>
                    ))}
                </ol>
            </nav>

            <ol className="mt-6 space-y-4">
                {article.steps.map((step, index) => (
                    <motion.li
                        key={step}
                        initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, ease: EASE_OUT, delay: 0.05 + index * 0.04 }}
                        className="flex gap-3.5"
                    >
                        <span className="grid size-7 shrink-0 place-items-center rounded-full border border-[#C9D7EA] bg-white font-mono text-xs font-semibold text-[#2451C5]">
                            {index + 1}
                        </span>
                        <span className="pt-0.5 text-[15px] leading-6 text-[#243556]">{step}</span>
                    </motion.li>
                ))}
            </ol>

            {article.tip && (
                <p className="mt-6 border-l-2 border-[#2451C5] pl-3.5 text-sm leading-6 text-[#4A5878]">
                    <span className="font-semibold text-[#12234A]">Consejo: </span>
                    {article.tip}
                </p>
            )}

            {article.action && (
                <Link
                    href={article.action.href}
                    prefetch={false}
                    onClick={onNavigate}
                    className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-[#2451C5] px-4 text-sm font-semibold text-white transition hover:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/25"
                >
                    {article.action.label}
                    <ArrowRight className="size-4" />
                </Link>
            )}

            {related.length > 0 && (
                <div className="mt-8 border-t border-[#E8EEF6] pt-4">
                    <p className="text-xs font-semibold text-[#65738A]">También te puede servir</p>
                    <ul className="mt-1">
                        {related.map((item) => (
                            <li key={item.id}>
                                <button
                                    type="button"
                                    onClick={() => onOpenRelated(item)}
                                    className="flex w-full items-center justify-between gap-3 rounded-lg py-2 text-left text-sm font-semibold text-[#243556] transition hover:text-[#1E40AF]"
                                >
                                    {item.question}
                                    <ChevronRight className="size-4 shrink-0 text-[#B5C2D6]" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </article>
    )
}
