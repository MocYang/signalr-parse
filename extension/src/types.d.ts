// 构建时用 esbuild 的 text loader 把 CSS 读成字符串，注入 shadow root
declare module '*.css' {
  const css: string;
  export default css;
}

// 固化当前面板代码的构建版本，避免扩展更新后旧页面误报新版。
declare const __EXTENSION_VERSION__: string;
