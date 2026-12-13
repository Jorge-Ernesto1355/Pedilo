// Apoyo de las pruebas de skeletons de carga: anota qué skeleton de página llega a verse.

type Watched = Window & typeof globalThis & { __skeletons: string[] }

/** Anota, en orden, cada skeleton de página que llega a verse (no las copias ocultas). */
export function watchSkeletons(win: Window) {
    const watched = win as Watched
    watched.__skeletons = []
    const record = () => {
        for (const el of win.document.querySelectorAll<HTMLElement>('main[aria-busy="true"]')) {
            if (el.getClientRects().length === 0) continue
            const label = el.getAttribute('aria-label') ?? ''
            if (watched.__skeletons.at(-1) !== label) watched.__skeletons.push(label)
        }
    }
    new watched.MutationObserver(record).observe(win.document, {
        childList: true,
        subtree: true,
        attributes: true,
    })
    const tick = () => {
        record()
        win.requestAnimationFrame(tick)
    }
    win.requestAnimationFrame(tick)
}

/** Los skeletons vistos desde la carga (o desde el último forgetSkeletons). */
export const skeletons = () => cy.window().then((win) => (win as Watched).__skeletons)

export const forgetSkeletons = () =>
    cy.window().then((win) => {
        ;(win as Watched).__skeletons.length = 0
    })
