// Almacén llave → valor en IndexedDB para lo que la comanda necesita sin internet (catálogo,
// recetas). localStorage se queda corto (unos 5 MB para todo el sitio y bloquea al escribir);
// IndexedDB guarda mucho más y no congela la pantalla. Sin IndexedDB (modo privado de algunos
// navegadores) todo sigue funcionando en línea: solo no se guarda nada.

const DB_NAME = 'pedilo-offline'
const STORE = 'kv'
const VERSION = 1

let opening: Promise<IDBDatabase | null> | null = null

function open(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    opening ??= new Promise((resolve) => {
        try {
            const request = indexedDB.open(DB_NAME, VERSION)
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(STORE)) {
                    request.result.createObjectStore(STORE)
                }
            }
            request.onsuccess = () => {
                const db = request.result
                // Otra pestaña con una versión nueva necesita cerrar esta conexión.
                db.onversionchange = () => {
                    db.close()
                    opening = null
                }
                resolve(db)
            }
            request.onerror = () => resolve(null)
            request.onblocked = () => resolve(null)
        } catch {
            resolve(null)
        }
    })
    return opening
}

function run<T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
    return open().then(
        (db) =>
            new Promise<T | undefined>((resolve) => {
                if (!db) return resolve(undefined)
                try {
                    const transaction = db.transaction(STORE, mode)
                    const request = operation(transaction.objectStore(STORE))
                    transaction.oncomplete = () => resolve(request ? request.result : undefined)
                    transaction.onerror = () => resolve(undefined)
                    transaction.onabort = () => resolve(undefined)
                } catch {
                    resolve(undefined)
                }
            }),
    )
}

export function offlineGet<T>(key: string): Promise<T | undefined> {
    return run<T>('readonly', (store) => store.get(key) as IDBRequest<T>)
}

export function offlineSet(key: string, value: unknown): Promise<void> {
    return run('readwrite', (store) => {
        store.put(value, key)
    }).then(() => undefined)
}

/** Al cerrar sesión: nada de la cuenta se queda en el dispositivo. */
export function offlineClear(): Promise<void> {
    return run('readwrite', (store) => {
        store.clear()
    }).then(() => undefined)
}
