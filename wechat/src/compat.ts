// Three creates a default LoadingManager as soon as it is imported. Some
// mini game runtimes lack the browser fetch APIs, including AbortController.
// This offline game generates all assets locally. Its manager needs only
// cancellation state, scoped to this bundle without modifying GameGlobal.
class OfflineAbortController {
  readonly signal = { aborted: false }
  abort() { this.signal.aborted = true }
}

export const AbortController = (typeof globalThis !== 'undefined' && globalThis.AbortController)
  || OfflineAbortController
