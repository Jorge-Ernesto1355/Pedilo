/** Borrador que devuelve el backend después de leer las fotos (todavía no se guarda nada). */
export type ScannedMenuDraft = {
    categories: Array<{
        name: string
        /** Categoría del menú con el mismo nombre: los productos se agregarían ahí. */
        existingCategoryId: string | null
        products: Array<{
            name: string
            description: string | null
            /** `null` cuando no se leyó un precio: el dueño debe escribirlo. */
            price: number | null
            /** Nombres de `ingredients` que usa. Opcional: un backend anterior no lo manda. */
            ingredients?: string[]
        }>
    }>
    /** Ingredientes detectados, una vez cada uno. Opcional: un backend anterior no lo manda. */
    ingredients?: ScannedIngredient[]
    /** Recetas base sugeridas por ingredientes que se repiten. Opcional en un backend anterior. */
    recipes?: ScannedRecipe[]
    /** Extras ("Extra queso $15"): se guardan como opciones globales. Opcional en un backend anterior. */
    extraGroups?: ScannedExtraGroup[]
    /** Productos que parecen combos y qué incluyen. Opcional en un backend anterior. */
    combos?: ScannedCombo[]
    warnings: Array<'TRUNCATED' | 'MISSING_PRICES'>
}

export type IngredientUnit = 'G' | 'ML' | 'UNIT'

/** Posición de un producto en el borrador o en el payload. */
export type ProductRef = { categoryIndex: number; productIndex: number }

export type ScannedRecipe = {
    name: string
    /** Receta base que el negocio ya tiene con esos ingredientes: solo se asigna. */
    existingTemplateId: string | null
    /** Nombres de `ingredients`. */
    ingredients: string[]
    products: ProductRef[]
}

/** Grupo de extras leído del menú. */
export type ScannedExtraGroup = {
    name: string
    /** Grupo de opciones globales que el negocio ya tiene con ese nombre: se suman ahí. */
    existingGroupId: string | null
    /** Opciones que ese grupo ya tiene: no se vuelven a crear. */
    existingOptions: string[]
    /** Posiciones de `categories` cuyos productos llevan estos extras, según el menú. */
    categories: number[]
    /** `price` es `null` si no se leyó; 0 si el menú dice que es gratis. */
    options: Array<{ name: string; price: number | null }>
}

/** Un producto del borrador que parece combo. */
export type ScannedCombo = {
    product: ProductRef
    items: Array<{
        /** Como se leyó en el menú ("papas"). */
        name: string
        quantity: number
        /** Producto del borrador que coincide; `null` si no se encontró. */
        product: ProductRef | null
    }>
    /** Lo que el cliente elige ("Papas: francesa o gajo"). Opcional en un backend anterior. */
    optionGroups?: Array<{
        name: string
        options: Array<{ name: string; product: ProductRef | null }>
    }>
}

export type ScannedIngredient = {
    name: string
    /** Sugerida por la lectura; en Inventario no se puede cambiar después de crear el ingrediente. */
    unit: IngredientUnit
    /** Ya está en el inventario con ese nombre: no se crea otro. */
    existingIngredientId: string | null
}

/** Lo que se manda al confirmar, ya revisado por el dueño. */
export type MenuImportPayload = {
    categories: Array<{
        existingCategoryId: string | null
        name: string
        products: Array<{
            name: string
            description: string | null
            price: number
            /** Receta propia: ingredientes que no vienen de una receta base, con su cantidad. */
            ingredients?: Array<{ ingredient: string; quantity: number }>
        }>
    }>
    /** Ingredientes para Inventario, sin cantidades. Los que ya existen no se duplican. */
    ingredients?: Array<{ name: string; unit: IngredientUnit }>
    /** Recetas base con cantidad por porción; `products` en posiciones de este payload. */
    recipes?: Array<{
        name: string
        existingTemplateId: string | null
        lines: Array<{ ingredient: string; quantity: number }>
        products: ProductRef[]
    }>
    /** Extras como grupos de opciones globales; `products` en posiciones de este payload. */
    extraGroups?: Array<{
        name: string
        existingGroupId: string | null
        options: Array<{
            name: string
            price: number
            minSelections: number
            maxSelections: number
        }>
        products: ProductRef[]
    }>
    /** Productos del payload que se guardan como combo, con lo que incluyen. */
    combos?: Array<{
        product: ProductRef
        items: Array<{ product: ProductRef; quantity: number }>
        /** El cliente elige una opción de cada grupo. */
        optionGroups?: Array<{ name: string; products: ProductRef[] }>
    }>
}

/** Qué pasó con cada categoría enviada, en el mismo orden del payload. */
export type MenuImportCategoryResult = {
    categoryId: string
    name: string
    /** `created`: se creó; `existing`: se usó una que ya estaba en el menú. */
    status: 'created' | 'existing'
    createdProducts: string[]
    /** Ya existían en la categoría con el mismo nombre y no se duplicaron. */
    skippedProducts: string[]
}

export type MenuImportResult = {
    createdCategories: number
    reusedCategories: number
    createdProducts: number
    skippedProducts: number
    /** Detalle por categoría. Opcional: un backend anterior no lo manda. */
    categories?: MenuImportCategoryResult[]
    /** Qué pasó con los ingredientes enviados. Opcional: un backend anterior no lo manda. */
    ingredients?: { created: string[]; existing: string[] }
    /** Recetas creadas o asignadas. Opcional: un backend anterior no lo manda. */
    recipes?: Array<{ name: string; status: 'created' | 'existing'; products: string[] }>
    /** Productos a los que se les ligaron ingredientes propios. */
    productRecipes?: Array<{ product: string; ingredients: string[] }>
    /** Grupos de extras creados o completados. Opcional: un backend anterior no lo manda. */
    extraGroups?: Array<{
        name: string
        status: 'created' | 'existing'
        /** Opciones agregadas al grupo. */
        options: string[]
        products: string[]
    }>
    /** Combos guardados. Opcional: un backend anterior no lo manda. */
    combos?: Array<{
        name: string
        /** `existing`: ya existía un producto con ese nombre y no se cambió. */
        status: 'created' | 'existing'
        /** Lo que incluye, p. ej. "2× Taco al pastor". */
        products: string[]
        /** Lo que el cliente elige, p. ej. "Papas: Papas a la francesa o Papas gajo". */
        options?: string[]
    }>
}
