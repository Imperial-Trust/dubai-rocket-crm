const HAS_DIMENSION_ATTR_REGEX = /\s(?:width|height)\s*=/i;
const HAS_INLINE_STYLE_REGEX = /\sstyle\s*=\s*(['"])/i;
const WIDTH_HEIGHT_STYLE_REGEX = /(?:^|;)\s*(?:width|min-width|max-width|height|min-height|max-height)\s*:\s*[^;]+;?/gi;
const NOWRAP_STYLE_REGEX = /(?:^|;)\s*white-space\s*:\s*nowrap\s*;?/gi;
const DIMENSION_ATTR_REGEX = /\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const MAX_STYLE_NORMALIZATION_LENGTH = 500_000;

const RESPONSIVE_EMAIL_STYLE = `<style>
.lovable-email-root,
.lovable-email-root * {
  box-sizing: border-box !important;
}

.lovable-email-root {
  width: 100% !important;
  max-width: 100% !important;
  overflow-wrap: anywhere !important;
}

.lovable-email-root .email-image-wrapper {
  width: 100%;
  overflow: hidden;
  border-radius: inherit;
}

.lovable-email-root .email-image-wrapper img {
  display: block;
  width: 100%;
  height: auto;
  object-fit: cover;
}

.lovable-email-root table {
  width: 100% !important;
  max-width: 100% !important;
  table-layout: auto !important;
}

.lovable-email-root td,
.lovable-email-root th,
.lovable-email-root p,
.lovable-email-root span,
.lovable-email-root div,
.lovable-email-root a,
.lovable-email-root li {
  white-space: normal !important;
  word-break: break-word !important;
  overflow-wrap: anywhere !important;
}
</style>`;

export function normalizeEmailHtml(html: string): string {
  if (!html) return html;

  let cleanedHtml = html;

  if (HAS_DIMENSION_ATTR_REGEX.test(cleanedHtml)) {
    cleanedHtml = cleanedHtml.replace(DIMENSION_ATTR_REGEX, '');
  }

  const canSafelyStripInlineWidthStyles = cleanedHtml.length <= MAX_STYLE_NORMALIZATION_LENGTH;
  if (canSafelyStripInlineWidthStyles && HAS_INLINE_STYLE_REGEX.test(cleanedHtml)) {
    cleanedHtml = cleanedHtml.replace(/\sstyle=(['"])(.*?)\1/gi, (_match, quote: string, styleValue: string) => {
      const cleanedStyle = styleValue
        .replace(WIDTH_HEIGHT_STYLE_REGEX, ';')
        .replace(NOWRAP_STYLE_REGEX, ';')
        .replace(/;;+/g, ';')
        .replace(/^\s*;|;\s*$/g, '')
        .trim();

      return cleanedStyle ? ` style=${quote}${cleanedStyle}${quote}` : '';
    });
  }

  // Wrap all <img> tags in .email-image-wrapper divs
  cleanedHtml = cleanedHtml.replace(/(<img\b[^>]*\/?>)/gi, '<div class="email-image-wrapper">$1</div>');

  return `${RESPONSIVE_EMAIL_STYLE}<div class="lovable-email-root">${cleanedHtml}</div>`;
}
