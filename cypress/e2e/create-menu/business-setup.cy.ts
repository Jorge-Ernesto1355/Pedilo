import { setBusinessTime } from '../../support/businessHours'
type BusinessApi = {
    id: string
    name: string
    slug: string
    description: string
    logoUrl?: string | null
    coverUrl?: string | null
    ubication: string
    ubicationMaps: { latitude: number; longitude: number } | null
    businessSchedule: {
        days: Array<{ key: string; label: string; enabled: boolean }>
        openTime: string
        closeTime: string
    }
}

const uniqueSuffix = () => `${Date.now()}${Cypress._.random(100, 999)}`

function inspect(label: string) {
    cy.log(label)
    cy.env(['uiDelay', 'pauseForInspection']).then(({ uiDelay, pauseForInspection }) => {
        const delay = Number(uiDelay ?? 0)
        if (delay > 0) cy.wait(delay)
        if (pauseForInspection === true) cy.pause()
    })
}

function registerFreshOwner(email: string, password: string) {
    cy.visit('/auth/register')
    inspect('Página de registro cargada')
    cy.get('[data-testid="register-name"]').type('Cypress Business Owner')
    cy.get('[data-testid="register-email"]').type(email)
    cy.get('[data-testid="register-password"]').type(password)
    cy.get('[data-testid="register-confirm-password"]').type(password)
    cy.get('[data-testid="register-legal"]').check()
    cy.get('[data-testid="register-submit"]').click()
    cy.location('pathname', { timeout: 15_000 }).should('eq', '/auth/login')
    inspect('Registro completado; página de login cargada')
    cy.get('[data-testid="login-email"]').type(email)
    cy.get('[data-testid="login-password"]').type(password)
    cy.get('[data-testid="login-submit"]').click()
    cy.location('pathname', { timeout: 15_000 }).should('eq', '/create-menu')
    inspect('Sesión iniciada; create-menu cargado')
}

// El negocio ya no se pide desde el navegador: el layout protegido lo precarga en el
// servidor. Un dueño recién registrado no tiene negocio, así que el estado inicial real
// es "sin negocio". El formulario sustituye a su skeleton solo cuando el negocio está
// confirmado, lo que ocurre después de hidratar: esperar a #businessName evita hacer
// clic antes de que React esté listo (esos clics se pierden).
function waitForProfileForm() {
    cy.get('#businessName', { timeout: 15_000 }).should('be.visible')
}

function visitCreateMenu() {
    cy.visit('/create-menu')
    waitForProfileForm()
    cy.contains('h1', 'Cuéntanos sobre tu negocio.').should('be.visible')
    inspect('Formulario de negocio visible')
}

function fillBusinessProfile(overrides: Partial<Record<string, string>> = {}) {
    cy.get('#businessName')
        .clear()
        .type(overrides.name ?? 'Tacos La Plaza')
    cy.get('#slug')
        .clear()
        .type(overrides.slug ?? `tacos-${uniqueSuffix()}`)
    cy.get('#location')
        .clear()
        .type(overrides.location ?? 'Culiacán, Sinaloa')
    cy.get('#description')
        .clear()
        .type(overrides.description ?? 'Tacos, quesadillas y aguas frescas.')
    setBusinessTime('open', overrides.openTime ?? '10:30')
    setBusinessTime('close', overrides.closeTime ?? '22:30')
}

function businessResponse(overrides: Partial<BusinessApi> = {}): BusinessApi {
    return {
        id: 'business-cypress-1',
        name: 'Tacos La Plaza',
        slug: 'tacos-la-plaza',
        description: 'Tacos, quesadillas y aguas frescas.',
        ubication: 'Culiacán, Sinaloa',
        ubicationMaps: null,
        businessSchedule: {
            days: [
                { key: 'monday', label: 'Lun', enabled: true },
                { key: 'tuesday', label: 'Mar', enabled: true },
                { key: 'wednesday', label: 'Mié', enabled: true },
                { key: 'thursday', label: 'Jue', enabled: true },
                { key: 'friday', label: 'Vie', enabled: true },
                { key: 'saturday', label: 'Sáb', enabled: true },
                { key: 'sunday', label: 'Dom', enabled: false },
            ],
            openTime: '10:30',
            closeTime: '22:30',
        },
        ...overrides,
    }
}

describe('Crear menú · perfil del restaurante', () => {
    let registerEmail = ''
    let registerPassword = 'Strong-pass-123'
    let ownerEmail = ''

    before(function () {
        cy.env(['testRegisterEmail', 'testRegisterPassword']).then(function ({
            testRegisterEmail,
            testRegisterPassword,
        }) {
            if (!testRegisterPassword) {
                this.skip()
                return
            }

            registerPassword = testRegisterPassword
            registerEmail = testRegisterEmail ?? 'cypress-business@example.test'
            const suffix = uniqueSuffix()
            ownerEmail = registerEmail.includes('@')
                ? registerEmail.replace('@', `+${suffix}@`)
                : `cypress-business-${suffix}@example.test`
        })
    })

    beforeEach(() => {
        cy.session(ownerEmail, () => registerFreshOwner(ownerEmail, registerPassword), {})
        visitCreateMenu()
    })

    // Los tests que crean un negocio real usan su propio dueño: el de la suite debe
    // seguir sin negocio para el resto de tests. (El negocio lo precarga el servidor,
    // así que ya no se puede simular con un mock del navegador.)
    function switchToFreshOwner(label: string) {
        const suffix = `${label}-${uniqueSuffix()}`
        const email = registerEmail.includes('@')
            ? registerEmail.replace('@', `+${suffix}@`)
            : `cypress-business-${suffix}@example.test`
        cy.session(email, () => registerFreshOwner(email, registerPassword), {})
        visitCreateMenu()
    }

    it('muestra todos los campos del perfil, horario y recursos opcionales', () => {
        cy.get('#businessName').should('be.visible')
        cy.get('#slug').should('be.visible')
        cy.get('#location').should('be.visible')
        cy.get('#description').should('be.visible')
        cy.get('#open-time').should('be.visible')
        cy.get('#close-time').should('be.visible')
        cy.get('#business-logo').should('exist')
        cy.get('#business-cover').should('exist')
        cy.contains('button', 'Marcar ubicación exacta').should('be.visible')
        cy.contains('button', 'Crear mi negocio').should('be.visible')
    })

    it('el asistente guía la creación y al terminar pasa a los primeros pasos con WhatsApp', () => {
        switchToFreshOwner('bot')
        const suffix = uniqueSuffix()
        const createdBusiness = businessResponse({
            name: `Tacos Bot ${suffix}`,
            slug: `tacos-bot-${suffix}`.slice(0, 30),
        })
        let settingsRequests = 0
        const emptySettings = {
            id: 'settings-first-business',
            businessId: createdBusiness.id,
            currency: 'MXN',
            phone: null,
            whatsapp: null,
            address: null,
            timezone: 'America/Mazatlan',
        }

        cy.intercept('GET', '**/api/v1/businesses/mine/menus', {
            statusCode: 200,
            body: { menus: [] },
        })
        cy.intercept('GET', '**/api/v1/businesses/settings', (request) => {
            settingsRequests += 1
            request.reply({ statusCode: 200, body: emptySettings })
        }).as('firstBusinessSettings')
        // Creación real: tras guardar, la página se refresca con el negocio del backend.
        cy.intercept('POST', '**/api/v1/businesses').as('createFirstBusiness')

        // Sin negocio: el asistente da la bienvenida y lo demás de la página aún no aparece.
        cy.get('aside[aria-label="Guía para crear tu negocio"]', { timeout: 5_000 })
            .should('be.visible')
            .and('contain', 'Soy tu guía en Pedilo')
        cy.contains('Cuando registres tu negocio, aquí armarás tu menú').should('be.visible')
        cy.get('#business-whatsapp').should('not.exist')
        cy.then(() => expect(settingsRequests).to.equal(0))
        fillBusinessProfile({
            name: createdBusiness.name,
            slug: createdBusiness.slug,
            location: createdBusiness.ubication,
            description: createdBusiness.description,
        })
        cy.contains('button', 'Crear mi negocio').click()
        cy.wait('@createFirstBusiness').its('response.statusCode').should('be.oneOf', [200, 201])

        // Confirma la creación y continúa sola con los primeros pasos, empezando por WhatsApp.
        cy.get('aside[aria-label="Guía para crear tu negocio"] [role="status"]').should(
            'contain',
            'ya está en Pedilo',
        )
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/dashboard/primeros-pasos')
        cy.contains('h2', '¿A qué WhatsApp te llegan los pedidos?').should('be.visible')
        cy.wait('@firstBusinessSettings')
        cy.get('#business-whatsapp').should('be.visible').and('have.value', '')
    })

    it('después de refrescar carga el negocio existente y lo guarda como edición', () => {
        switchToFreshOwner('existente')
        const suffix = uniqueSuffix()
        const name = `NEGOCIO-TEST-${suffix}`
        const slug = `negocio-test-${suffix}`.slice(0, 30)
        let createRequests = 0

        // Negocio real en el backend (el servidor lo precarga; un mock ya no aplica).
        // Las vistas previas de logo y portada no se cubren aquí: requerirían subir
        // imágenes reales al almacenamiento.
        cy.intercept('POST', '**/api/v1/businesses').as('createExistingBusiness')
        fillBusinessProfile({
            name,
            slug,
            location: 'Zona de prueba, Culiacán',
            description: 'Dato persistido para verificar la recuperación tras refresh.',
        })
        cy.contains('button', 'Crear mi negocio').click()
        cy.wait('@createExistingBusiness')
            .its('response.statusCode')
            .should('be.oneOf', [200, 201])
        cy.contains('Cambios guardados').should('be.visible')

        // Tras crear, la app pasa sola a los primeros pasos; se vuelve a «Negocio» para editar.
        cy.location('pathname', { timeout: 15_000 }).should('eq', '/dashboard/primeros-pasos')
        cy.visit('/create-menu')
        cy.reload()
        waitForProfileForm()
        cy.get('#businessName').should('have.value', name)
        cy.get('#slug').should('have.value', slug)
        cy.get('#location').should('have.value', 'Zona de prueba, Culiacán')
        cy.get('#description').should(
            'have.value',
            'Dato persistido para verificar la recuperación tras refresh.',
        )
        cy.get(`button[aria-label="Abrir menú de ${name}"]`)
            .should('be.visible')
            .and('contain', name)
        cy.get('input[type="file"]#business-logo').should('exist')
        cy.get('input[type="file"]#business-cover').should('exist')
        cy.get('#businessName').should('not.have.value', 'La Esquina')

        cy.intercept('POST', '**/api/v1/businesses', (request) => {
            createRequests += 1
            request.continue()
        }).as('unexpectedCreate')
        cy.intercept('PATCH', '**/api/v1/businesses/*').as('updateExistingBusiness')

        cy.get('#description').clear().type('Descripción editada desde el negocio recuperado.')
        cy.contains('button', 'Guardar cambios').click()
        cy.wait('@updateExistingBusiness').its('request.method').should('eq', 'PATCH')
        cy.then(() => expect(createRequests).to.eq(0))
    })

    it('después de refrescar muestra crear negocio solo cuando el backend confirma que no existe', () => {
        // El dueño de la suite no tiene negocio en el backend: el servidor lo confirma.
        cy.reload()
        waitForProfileForm()

        // Sin negocio el formulario arranca vacío: "La Esquina" es solo el ejemplo.
        cy.get('#businessName', { timeout: 15_000 })
            .should('have.value', '')
            .and('have.attr', 'placeholder', 'Ej. La Esquina')
        cy.get('#slug').should('have.value', '')
        cy.contains('button', 'Crear mi negocio').should('be.visible')
        cy.get('button[aria-label="Abrir menú de Tu negocio"]').should('be.visible')
    })

    it('valida campos obligatorios y horarios sin enviar la creación', () => {
        let createCalls = 0
        cy.intercept('POST', '**/api/v1/businesses', () => {
            createCalls += 1
        }).as('createBusiness')

        cy.get('#businessName').clear()
        cy.get('#slug').clear()
        setBusinessTime('open', '19:00')
        setBusinessTime('close', '09:00')
        cy.get('[role="checkbox"]').then(($days) => {
            const enabledIndexes = $days
                .toArray()
                .flatMap((day, index) =>
                    day.getAttribute('aria-checked') === 'true' ? [index] : [],
                )
            const lastEnabledIndex = enabledIndexes.at(-1)

            expect(enabledIndexes.length).to.be.greaterThan(0)
            enabledIndexes.slice(0, -1).forEach((index) => {
                cy.get('[role="checkbox"]').eq(index).click()
            })
            if (lastEnabledIndex !== undefined) {
                cy.get('[role="checkbox"]').eq(lastEnabledIndex).click()
            }
        })
        cy.contains('Selecciona al menos un día.').should('be.visible')
        cy.contains('button', 'Crear mi negocio').click()

        cy.contains('Escribe el nombre de tu negocio.').should('be.visible')
        cy.contains('Escribe una URL para tu negocio.').should('be.visible')
        cy.contains('La hora de cierre debe ser posterior.').should('be.visible')
        cy.then(() => expect(createCalls).to.eq(0))
    })

    it('envía nombre, slug, ubicación, horario, coordenadas, logo y portada', () => {
        const response = businessResponse({
            name: 'Tacos La Plaza Centro',
            slug: 'tacos-la-plaza-centro',
            ubication: 'Centro, Culiacán',
            ubicationMaps: { latitude: 24.8091, longitude: -107.394 },
        })
        let requestBody = ''

        cy.intercept('POST', '**/api/v1/businesses', (request) => {
            // Con imágenes reales el multipart llega en binario (de otro realm: sin instanceof).
            const body: unknown = request.body
            const tag = Object.prototype.toString.call(body)
            requestBody =
                typeof body === 'string'
                    ? body
                    : tag === '[object ArrayBuffer]' || tag === '[object Uint8Array]'
                      ? new TextDecoder().decode(new Uint8Array(body as ArrayBuffer))
                      : `${tag} ${JSON.stringify(body)}`
            request.reply({ statusCode: 201, body: { business: response } })
        }).as('createBusiness')
        cy.intercept('GET', '**/api/v1/businesses/mine', {
            statusCode: 200,
            body: { business: response },
        }).as('getCreatedBusiness')
        cy.intercept('GET', '/api/geocoding/search**', { body: { results: [] } })

        fillBusinessProfile({
            name: response.name,
            slug: response.slug,
            location: response.ubication,
            description: response.description,
        })
        // Las imágenes se abren antes de aceptarse: tienen que ser imágenes reales.
        cy.fixture('images/catalog-image.png', null).then((image) => {
            cy.get('#business-logo').selectFile(
                { contents: image, fileName: 'logo.png', mimeType: 'image/png' },
                { force: true },
            )
            cy.get('#business-cover').selectFile(
                { contents: image, fileName: 'cover.png', mimeType: 'image/png' },
                { force: true },
            )
        })
        cy.contains('button', 'Crear mi negocio').should('not.be.disabled')
        cy.contains('button', 'Marcar ubicación exacta').click()
        cy.get('#latitude').clear().type('24.8091')
        cy.get('#longitude').clear().type('-107.394')
        cy.contains('button', 'Guardar ubicación').click()
        cy.contains('button', 'Crear mi negocio').click()

        cy.wait('@createBusiness').its('request.method').should('eq', 'POST')
        cy.wait('@getCreatedBusiness')
        cy.then(() => {
            expect(requestBody).to.include('Tacos La Plaza Centro')
            expect(requestBody).to.include('tacos-la-plaza-centro')
            expect(requestBody).to.include('Centro, Culiacán')
            expect(requestBody).to.include('businessSchedule')
            expect(requestBody).to.include('logo')
            expect(requestBody).to.include('cover')
            expect(requestBody).to.include('ubicationMaps')
        })
        cy.contains('Cambios guardados').should('be.visible')
    })

    it('limita la longitud de ubicación y descripción antes de enviar', () => {
        let createCalls = 0
        cy.intercept('POST', '**/api/v1/businesses', () => {
            createCalls += 1
        }).as('createBusiness')

        cy.get('#businessName').clear().type('N'.repeat(41))
        cy.get('#slug').clear().type('s'.repeat(31))
        cy.get('#location').clear().type('L'.repeat(101))
        cy.get('#description').clear().type('D'.repeat(231))
        cy.get('#location').should('have.value', 'L'.repeat(100))
        cy.get('#description').should('have.value', 'D'.repeat(230))
        cy.contains('button', 'Crear mi negocio').click()

        cy.contains('Usa 40 caracteres o menos.').should('be.visible')
        cy.contains('Usa 100 caracteres o menos.').should('not.exist')
        cy.contains('Usa 230 caracteres o menos.').should('not.exist')
        cy.then(() => expect(createCalls).to.eq(0))
    })

    it('sugiere la localidad, municipio y estado al buscar una ubicación', () => {
        cy.intercept('GET', '/api/geocoding/search**', {
            body: {
                results: [
                    {
                        place_id: 123,
                        display_name: 'Mochicahui, El Fuerte, Sinaloa, México',
                        lat: '26.7331',
                        lon: '-108.9332',
                        address: {
                            village: 'Mochicahui',
                            county: 'El Fuerte',
                            state: 'Sinaloa',
                            country: 'México',
                        },
                    },
                ],
            },
        }).as('searchLocation')

        cy.get('#location').clear().type('Mochicahui')
        cy.wait('@searchLocation')
        cy.contains('button', 'Mochicahui, El Fuerte, Sinaloa').click()
        cy.get('#location').should('have.value', 'Mochicahui, El Fuerte, Sinaloa')
    })

    it('muestra los estados de carga y ausencia de resultados', () => {
        cy.intercept('GET', '/api/geocoding/search**', (request) => {
            request.reply({ delay: 500, body: { results: [] } })
        }).as('emptyLocationSearch')

        cy.get('#location').type('Lugar inexistente')
        cy.contains('Buscando ubicaciones…', { timeout: 2_000 }).should('be.visible')
        cy.wait('@emptyLocationSearch')
        cy.contains('No se encontraron ubicaciones').should('be.visible')
    })

    it('muestra un error cuando falla el servicio de ubicaciones', () => {
        cy.intercept('GET', '/api/geocoding/search**', {
            statusCode: 502,
            body: { error: 'No se pudieron cargar las ubicaciones.' },
        }).as('failedLocationSearch')

        cy.get('#location').type('Mochicahui')
        cy.wait('@failedLocationSearch')
        cy.contains('No se pudieron cargar las ubicaciones. Intenta nuevamente').should(
            'be.visible',
        )
    })

    it('no guarda coordenadas inválidas desde el selector de ubicación', () => {
        let createCalls = 0
        cy.intercept('POST', '**/api/v1/businesses', () => {
            createCalls += 1
        }).as('createBusiness')

        cy.contains('button', 'Marcar ubicación exacta').click()
        cy.get('#latitude').clear().type('91')
        cy.get('#longitude').clear().type('-181')
        cy.contains('button', 'Guardar ubicación').click()
        cy.contains('Latitud inválida.').should('be.visible')
        cy.contains('Longitud inválida.').should('be.visible')
        cy.get('[role="dialog"]').should('be.visible')

        cy.get('#latitude').clear().type('24.8091')
        cy.get('#longitude').clear().type('-107.394')
        cy.contains('button', 'Guardar ubicación').click()
        cy.get('[role="dialog"]').should('not.exist')
        cy.then(() => expect(createCalls).to.eq(0))
    })

    it('evita crear dos negocios al hacer doble click mientras el POST sigue pendiente', () => {
        let createCalls = 0
        cy.intercept('POST', '**/api/v1/businesses', (request) => {
            createCalls += 1
            request.reply({ delay: 800, statusCode: 201, body: { business: businessResponse() } })
        }).as('createBusiness')

        fillBusinessProfile()
        cy.get('form button[type="submit"]').click()
        cy.get('form button[type="submit"]')
            .should('be.disabled')
            .and('have.attr', 'aria-busy', 'true')
            .and('contain', 'Creando negocio…')
            .click({ force: true })
        cy.then(() => expect(createCalls).to.eq(1))
        cy.wait('@createBusiness')
    })

    it('muestra el error del backend cuando el slug ya existe y permite corregirlo', () => {
        cy.intercept('POST', '**/api/v1/businesses', {
            statusCode: 409,
            body: {
                error: {
                    code: 'SLUG_ALREADY_EXISTS',
                    message: 'La URL del negocio ya está en uso.',
                    fieldErrors: { slug: ['La URL del negocio ya está en uso.'] },
                },
            },
        }).as('createBusiness')

        fillBusinessProfile({ slug: 'slug-existente' })
        cy.contains('button', 'Crear mi negocio').click()
        cy.wait('@createBusiness')
        cy.get('#slug').should('have.value', 'slug-existente')
        cy.get('#slug')
            .parent()
            .find('[role="alert"]')
            .should('be.visible')
            .and('contain', 'La URL del negocio ya está en uso.')
        cy.get('form button[type="submit"]')
            .parent()
            .find('[role="alert"]')
            .should('be.visible')
            .and('contain', 'La URL del negocio ya está en uso.')

        cy.get('#slug').clear().type(`slug-libre-${uniqueSuffix()}`)
        cy.get('#slug')
            .invoke('val')
            .should('match', /^slug-libre-/)
    })

    it('muestra error 500 y permite reintentar sin bloquear el formulario', () => {
        let createCalls = 0
        cy.intercept('POST', '**/api/v1/businesses', (request) => {
            createCalls += 1
            if (createCalls === 1) {
                request.reply({
                    statusCode: 500,
                    body: {
                        error: { code: 'INTERNAL_ERROR', message: 'Error temporal del servidor.' },
                    },
                })
                return
            }
            request.reply({ statusCode: 201, body: { business: businessResponse() } })
        }).as('createBusiness')

        fillBusinessProfile()
        cy.contains('button', 'Crear mi negocio').click()
        cy.wait('@createBusiness')
        cy.contains(
            'Ocurrió un problema en el servidor. Inténtalo nuevamente en unos momentos.',
        ).should('be.visible')

        cy.contains('button', 'Crear mi negocio').should('not.be.disabled').click()
        cy.wait('@createBusiness')
        cy.then(() => expect(createCalls).to.eq(2))
    })

    it('guarda moneda y zona horaria desde la configuración del negocio', () => {
        const response = businessResponse()
        cy.intercept('POST', '**/api/v1/businesses', {
            statusCode: 201,
            body: { business: response },
        }).as('createBusiness')
        cy.intercept('GET', '**/api/v1/businesses/mine', {
            statusCode: 200,
            body: { business: response },
        })
        cy.intercept('GET', '**/api/v1/businesses/settings', {
            statusCode: 200,
            body: {
                id: 'settings-1',
                businessId: response.id,
                currency: 'MXN',
                phone: null,
                whatsapp: null,
                address: null,
                timezone: 'America/Mazatlan',
            },
        }).as('getSettings')
        cy.intercept('PATCH', '**/api/v1/businesses/settings', (request) => {
            expect(request.body).to.deep.include({ currency: 'USD', timezone: 'UTC' })
            request.reply({
                statusCode: 200,
                body: {
                    id: 'settings-1',
                    businessId: response.id,
                    currency: 'USD',
                    phone: null,
                    whatsapp: null,
                    address: null,
                    timezone: 'UTC',
                },
            })
        }).as('updateSettings')

        fillBusinessProfile()
        cy.contains('button', 'Crear mi negocio').click()
        cy.wait('@createBusiness')
        cy.contains('button', 'Configurar').click()
        cy.wait('@getSettings')
        cy.get('#settings-whatsapp').should('not.exist')
        cy.get('#settings-currency').select('USD')
        cy.get('#settings-timezone').select('UTC')
        cy.get('[role="dialog"]').contains('button', 'Guardar cambios').click()
        cy.wait('@updateSettings')
        cy.get('[role="dialog"]').should('not.exist')
    })

    it('persiste los datos reales después de recargar la página', () => {
        const suffix = uniqueSuffix()
        const expectedName = `Cypress Persist ${suffix}`
        const expectedSlug = `cypress-persist-${suffix}`.slice(0, 30)
        cy.intercept('POST', '**/api/v1/businesses').as('createBusiness')
        cy.intercept('GET', '**/api/v1/businesses/mine', (request) => request.continue()).as(
            'getBusinessMine',
        )

        fillBusinessProfile({
            name: expectedName,
            slug: expectedSlug,
            location: 'Mazatlán, Sinaloa',
            description: 'Perfil creado por Cypress para verificar persistencia.',
            openTime: '08:00',
            closeTime: '21:00',
        })
        cy.contains('button', 'Crear mi negocio').click()
        cy.wait('@createBusiness').its('response.statusCode').should('be.oneOf', [200, 201])
        cy.wait('@getBusinessMine')
        cy.get('#businessName').should('have.value', expectedName)
        cy.contains('Cambios guardados').should('be.visible')

        cy.reload()
        cy.contains('h1', 'Cuéntanos sobre tu negocio.').should('be.visible')
        cy.get('#businessName').should('not.have.value', 'La Esquina')
        cy.get('#businessName').should('have.value', expectedName)
        cy.get('#slug').should('have.value', expectedSlug)
        cy.get('#location').should('have.value', 'Mazatlán, Sinaloa')
        cy.get('#description').should(
            'have.value',
            'Perfil creado por Cypress para verificar persistencia.',
        )
        cy.get('#open-time').should('have.attr', 'data-value', '08:00')
        cy.get('#close-time').should('have.attr', 'data-value', '21:00')
    })
})

export {}
