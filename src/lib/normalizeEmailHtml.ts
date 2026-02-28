const DIMENSION_STYLE_REGEX = /(?:^|;)\s*(?:width|min-width|max-width|height|min-height|max-height)\s*:\s*[^;]+;?/gi;

export function normalizeEmailHtml(html: string): string {
  if (!html) return html;

  return html
    .replace(/\s(?:width|height)=['"][^'"]*['"]/gi, '')
    .replace(/\sstyle=(['"])(.*?)\1/gi, (_match, quote: string, styleValue: string) => {
      const cleanedStyle = styleValue
        .replace(DIMENSION_STYLE_REGEX, ';')
        .replace(/;;+/g, ';')
        .replace(/^\s*;|;\s*$/g, '')
        .trim();

      return cleanedStyle ? ` style=${quote}${cleanedStyle}${quote}` : '';
    });
}
