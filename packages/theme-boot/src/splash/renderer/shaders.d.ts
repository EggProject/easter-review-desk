// The splash plugin of build-options.ts loads a shader as its text.
declare module "*.glsl" {
  const source: string
  export default source
}
