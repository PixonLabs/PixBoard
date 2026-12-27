// Imported first, so it runs before anything else in the frame. Network rules don't cover WebRTC or WebTransport.
// Nothing inline can start here, so every page a script runs in has run this file first.
for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebTransport']) {
  try {
    delete (window as unknown as Record<string, unknown>)[name]
    Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false })
  } catch {
    // Already gone for good.
  }
}
