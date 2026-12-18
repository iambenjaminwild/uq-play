/**
 * useParty — hosted-relay shim.
 *
 * The ported Stage phone code imports `getSocket` from './useParty'
 * (Socket.IO on the LAN app). Here it resolves to the injected
 * RelaySocket — same on/off/emit surface.
 */
export { getSocket } from './api';
