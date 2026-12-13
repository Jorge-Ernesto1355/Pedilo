'use client'

import { useSyncExternalStore } from 'react'
import {
    getConnectivity,
    isOnline,
    subscribeConnectivity,
    type ConnectivitySnapshot,
} from './connectivity'

const SERVER_SNAPSHOT: ConnectivitySnapshot = {
    browserOnline: true,
    unreachable: false,
    offlineSince: null,
}

function getServerSnapshot() {
    return SERVER_SNAPSHOT
}

/** Estado de la conexión para la interfaz (ver connectivity.ts). En el servidor, conectado. */
export function useConnectivity() {
    const snapshot = useSyncExternalStore(subscribeConnectivity, getConnectivity, getServerSnapshot)
    return { online: isOnline(snapshot), offlineSince: snapshot.offlineSince }
}
