/**
 * Runtime detection helper for Tauri desktop IPC bridge.
 * Prevents unhandled `Cannot read properties of undefined (reading 'invoke')`
 * when inspecting the UI directly in a standard browser without the Rust backend.
 */
export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { __TAURI_INTERNALS__?: { invoke?: unknown } }).__TAURI_INTERNALS__?.invoke === 'function'
  );
}
