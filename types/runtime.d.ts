// The only host APIs library code may use: available in every supported
// runtime (Node.js 18+, browsers, Deno, Bun, workers). Used by tsconfig.lib.json.
declare class TextEncoder {
  encode(input?: string): Uint8Array;
}
declare const console: { warn(...data: unknown[]): void };
