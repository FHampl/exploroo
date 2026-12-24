/** Style sheets are bundled as text, because the closed root takes them as a constructed sheet. */
declare module "*.css" {
  const text: string;
  // biome-ignore lint/style/noDefaultExport: this is what the bundler makes of a text import
  export default text;
}
