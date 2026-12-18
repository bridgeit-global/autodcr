/** Uniform font size (pt) for all application HTML preview/PDF body text. */
export const APPLICATION_LETTER_FONT_PT = 11;

/** Same line spacing as consultant appointment letters (Word-style body). */
export const APPLICATION_LETTER_LINE_HEIGHT = 1.5;

const fontPt = `${APPLICATION_LETTER_FONT_PT}pt`;

/** Injected at the top of paginated preview CSS — overrides shared letter CSS. */
export function applicationLetterTypographyRootCss(): string {
  return `:root {
  --application-letter-body-font-size: ${fontPt};
  --application-letter-title-font-size: ${fontPt};
  --application-letter-note-font-size: ${fontPt};
  --application-letter-line-height: ${APPLICATION_LETTER_LINE_HEIGHT};
}`;
}

/** Use in injected Paged.js overrides (matches appointment narrative body). */
export const APPLICATION_LETTER_LINE_HEIGHT_CSS =
  "var(--application-letter-line-height)";