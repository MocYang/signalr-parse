// 构建时用 esbuild 的 text loader 把 CSS 读成字符串，注入 shadow root
declare module '*.css' {
  const css: string;
  export default css;
}
