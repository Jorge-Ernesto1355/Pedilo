/** "Cebolla" → "Sin cebolla" (respeta siglas y nombres como "BBQ" o "E2E Queso"). */
export function withoutLabel(name: string) {
    const trimmed = name.trim()
    const lower = /^\p{Lu}\p{Ll}/u.test(trimmed)
        ? trimmed[0].toLowerCase() + trimmed.slice(1)
        : trimmed
    return `Sin ${lower}`
}

/** "Sin cebolla · Sin cilantro", o null si no se quitó nada. */
export function removedIngredientsLabel(removed: { name: string }[] | undefined): string | null {
    const names = (removed ?? []).map((item) => item.name.trim()).filter(Boolean)
    if (names.length === 0) return null
    return names.map(withoutLabel).join(' · ')
}
