// Selector del producto de regalo en el editor de la tarjeta de lealtad (Ajustes → /create-menu).
import {
    asOwner,
    GIFT_PRICE,
    loginOwnerUi,
    type LoyaltySeed,
    saveProgram,
    seedLoyalty,
} from './loyaltySupport'

const PROGRAM_URL = '**/api/v1/businesses/loyalty/program'
const trigger = '[data-cy="loyalty-reward-product"]'
const search = '[data-cy="loyalty-reward-search"]'
const option = '[data-cy="loyalty-reward-option"]'

let seed: LoyaltySeed

function openRewardSection() {
    cy.intercept('GET', PROGRAM_URL).as('getProgram')
    cy.visit('/create-menu')
    cy.get('#tarjeta-de-lealtad').scrollIntoView()
    cy.wait('@getProgram')
    cy.get('[data-cy="loyalty-skeleton"]').should('not.exist')
    cy.get('[data-cy="loyalty-section-toggle-programa"]').then(($button) => {
        if ($button.attr('aria-expanded') !== 'true') cy.wrap($button).click()
    })
    cy.get('[data-cy="loyalty-reward-type-FREE_PRODUCT"]').click()
}

describe('Lealtad · selector del producto de regalo', () => {
    before(() => {
        seedLoyalty().then((value) => {
            seed = value
        })
    })

    beforeEach(() => {
        asOwner(seed.a)
        saveProgram()
        loginOwnerUi(seed.a)
    })

    it('muestra un estado vacío claro y exige elegir un producto', () => {
        openRewardSection()
        cy.get(trigger)
            .should('contain', 'Elegir producto')
            .and('have.attr', 'data-product-id', '')
            // El borde rojo marca que falta elegir; el aviso va justo debajo.
            .and('have.css', 'border-top-color', 'rgb(180, 35, 24)')
        cy.get('[data-cy="loyalty-reward-picker"]').should(
            'contain',
            'Elige un producto de tu menú.',
        )
        cy.get('[data-cy="loyalty-save"]').should('be.disabled')
    })

    it('abre con la búsqueda enfocada, filtra y elige con Enter', () => {
        openRewardSection()
        cy.get(trigger).click()
        cy.get(search).should('be.focused')
        cy.get(option).should('have.length.at.least', 2)
        cy.get(search).type('agua')
        cy.get(option).should('have.length', 1).and('contain', 'Agua')
        cy.get(search).type('{enter}')
        cy.get(search).should('not.exist')
        cy.get(trigger)
            .should('have.attr', 'data-product-id', seed.a.giftProductId)
            .and('contain', 'E2E Lealtad Agua')
            .and('contain', `$${GIFT_PRICE.toFixed(2)}`)
            .and('contain', 'Cambiar')
            .and('be.focused')
        cy.get('[data-cy="loyalty-reward-picker"]').should(
            'contain',
            'Tu cliente lo recibe gratis al completar los 8 sellos.',
        )
        cy.get('[data-cy="loyalty-save"]').should('be.enabled')
    })

    it('se maneja con teclado: flechas, Enter y Escape', () => {
        openRewardSection()
        cy.get(trigger).click()
        cy.get(search).should('be.focused')
        // Con las flechas se recorre la lista y Enter elige la opción resaltada.
        cy.get(search).type('{downArrow}{enter}')
        cy.get(search).should('not.exist')
        cy.get(trigger).should('be.focused').and('not.have.attr', 'data-product-id', '')
        // Escape cierra sin cambiar la elección y devuelve el foco al botón.
        cy.get(trigger)
            .invoke('attr', 'data-product-id')
            .then((chosen) => {
                cy.get(trigger).click()
                cy.get(search).type('{downArrow}{esc}')
                cy.get(search).should('not.exist')
                cy.get(trigger)
                    .should('be.focused')
                    .and('have.attr', 'aria-expanded', 'false')
                    .and('have.attr', 'data-product-id', chosen)
            })
    })

    it('sin resultados lo dice y marca el producto elegido al reabrir', () => {
        openRewardSection()
        cy.get(trigger).click()
        cy.get(search).type('zzzz')
        cy.get('[role="listbox"]').should('contain', 'Sin resultados para “zzzz”.')
        cy.get(search).clear().type('agua')
        cy.get(option).first().click()
        cy.get(trigger).click()
        cy.get(`${option}[data-product-id="${seed.a.giftProductId}"]`).should(
            'have.attr',
            'aria-selected',
            'true',
        )
    })

    it('guarda el producto elegido y sigue ahí al recargar', () => {
        cy.intercept('PUT', PROGRAM_URL).as('putProgram')
        openRewardSection()
        cy.get(trigger).click()
        cy.get(`${option}[data-product-id="${seed.a.giftProductId}"]`).click()
        cy.get('[data-cy="loyalty-save"]').click()
        cy.wait('@putProgram')
            .its('request.body')
            .should((body) => {
                expect(body.rewardType).to.eq('FREE_PRODUCT')
                expect(body.rewardProductId).to.eq(seed.a.giftProductId)
            })
        cy.reload()
        cy.get('#tarjeta-de-lealtad').scrollIntoView()
        cy.get('[data-cy="loyalty-section-toggle-programa"]').then(($button) => {
            if ($button.attr('aria-expanded') !== 'true') cy.wrap($button).click()
        })
        cy.get(trigger)
            .should('have.attr', 'data-product-id', seed.a.giftProductId)
            .and('contain', 'E2E Lealtad Agua')
    })

    it('captura de pantalla en escritorio y móvil', () => {
        const focusPicker = (top: number) =>
            cy
                .get('[data-cy="loyalty-reward-picker"]')
                .scrollIntoView({ offset: { top: -top, left: 0 } })

        cy.viewport(1280, 900)
        openRewardSection()
        focusPicker(430)
        cy.screenshot('reward-picker-empty-desktop', { capture: 'viewport' })
        cy.get(trigger).click()
        focusPicker(430)
        cy.screenshot('reward-picker-open-desktop', { capture: 'viewport' })
        cy.get(option).first().click()
        focusPicker(430)
        cy.screenshot('reward-picker-selected-desktop', { capture: 'viewport' })

        cy.viewport(390, 844)
        focusPicker(330)
        cy.screenshot('reward-picker-selected-mobile', { capture: 'viewport' })
        cy.get(trigger).click()
        focusPicker(330)
        cy.screenshot('reward-picker-open-mobile', { capture: 'viewport' })
    })
})
