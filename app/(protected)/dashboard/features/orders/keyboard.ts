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
].join(',')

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
    return (
        event.key === 'Enter' &&
        !event.repeat &&
        !event.isComposing &&
        !event.defaultPrevented &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
    )
}
