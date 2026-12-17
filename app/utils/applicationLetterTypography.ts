/** Uniform font size (pt) for all application HTML preview/PDF body text. */
export const APPLICATION_LETTER_FONT_PT = 11;

const fontPt = `${APPLICATION_LETTER_FONT_PT}pt`;

/** Injected at the top of paginated preview CSS — overrides shared letter CSS. */
export function applicationLetterTypographyRootCss(): string {
  return `:root {
  --application-letter-body-font-size: ${fontPt};
  --application-letter-title-font-size: ${fontPt};
  --application-letter-note-font-size: ${fontPt};
}`;
}