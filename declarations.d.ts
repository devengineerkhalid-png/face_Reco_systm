
declare module 'https://*' {
  const content: any;
  export default content;
  export const nets: any;
  export const detectSingleFace: any;
  export const euclideanDistance: any;
  // Fallback for any other named exports
  export const [key: string]: any;
}

// Allow the module to be used as a namespace for `import * as`
declare module 'https://esm.sh/*' {
  const content: any;
  export = content;
}
