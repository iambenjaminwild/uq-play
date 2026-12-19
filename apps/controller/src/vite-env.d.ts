/// <reference types="vite/client" />

declare module '*.svg?raw' {
  const content: string;
  export default content;
}

declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
