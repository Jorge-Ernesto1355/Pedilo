export function money(value: number) {
    return value.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}
