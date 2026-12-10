declare module 'ggwave' {
  /** The ggwave WebAssembly module's factory (see chirp.ts for what it gives). */
  const factory: () => Promise<unknown>
  export default factory
}
