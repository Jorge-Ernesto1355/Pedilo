// Reglas de teclado compartidas por la cocina y "Nueva orden": Enter solo actúa como atajo cuando
// no tiene ya otro significado (escribir en un campo, pulsar el botón enfocado).

const INTERACTIVE_SELECTOR = [
    'input',
    'textarea',
    'select',
    'button',
    'a[href]',
    'summary',
    '[contenteditable]:not([contenteditable="false"])',
    '[role="button"]',
    '[role="textbox"]',
    '[role="combobox"]',
    '[role="menuitem"]',
    '[role="tab"]',
    '[role="option"]',
    // Lugares donde Enter no debe mover pedidos aunque tengan el foco (p. ej. la bandeja de
    // solicitudes recién vaciada con Enter: el siguiente Enter no sigue con la cocina).
    '[data-enter-shortcut="off"]',
].join(',')

/** Escribiendo en un campo: las letras son texto, no atajos. */
export function isTypingTarget(target: EventTarget | null) {
    if (!(target instanceof Element)) return false
    if (target instanceof HTMLElement && target.isContentEditable) return true
    return Boolean(target.closest('input, textarea, select, [role="textbox"], [role="combobox"]'))
}

/**
 * Enter sobre un campo o un control ya tiene su propio significado (escribir, enviar, pulsar
 * ese botón): ahí los atajos no actúan.
 */
export function isInteractiveTarget(target: EventTarget | null) {
    if (!(target instanceof Element)) return false
    if (target instanceof HTMLElement && target.isContentEditable) return true
    return Boolean(target.closest(INTERACTIVE_SELECTOR))
}

/** Enter "limpio": sin mantenerlo presionado, sin modificadores y sin composición de texto. */
export function isPlainEnter(event: KeyboardEvent) {
    return isPlainKey(event, 'Enter')
}

/** Barra espaciadora "limpia", con las mismas reglas que Enter. */
export function isPlainSpace(event: KeyboardEvent) {
    return isPlainKey(event, ' ')
}

function isPlainKey(event: KeyboardEvent, key: string) {
    return (
        event.key === key &&
        !event.repeat &&
        !event.isComposing &&
        !event.defaultPrevented &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
    )
}
