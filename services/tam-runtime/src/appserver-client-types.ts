// Minimal structural typing for the official Letta App Server client (what AppServerTam needs).
// The real client is imported by the deployment from letta-code; we type only the surface we use,
// so the Tamam repo does not take a hard runtime dependency on letta-code's internals.
export interface AppServerClient {
  runtimeStart(command: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  input(command: Record<string, unknown>): void;
  submitInput(command: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  onMessage(handler: (message: unknown, channel?: string) => void): () => void;
  close?(): void;
  connect?(): Promise<void>;
  conversationList?(command?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
