const DIMENSION_STYLE_REGEX = /(?:^|;)\s*(?:width|min-width|max-width|height|min-height|max-height)\s*:\s*[^;]+;?/gi;
const DIMENSION_ATTR_REGEX = /\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

const RESPONSIVE_EMAIL_STYLE = `<style>
.lovable-email-root,
.lovable-email-root * {
  max-width: 100% !important;
  min-width: 0 !important;
  box-sizing: border-box !important;
}

.lovable-email-root img,
.lovable-email-root svg,
.lovable-email-root video,
.lovable-email-root canvas {
  display: block !important;
  width: auto !important;
  height: auto !important;
  max-width: 100% !important;
}

.lovable-email-root table {
  width: 100% !important;
  max-width: 100% !important;
  table-layout: fixed !important;
}

.lovable-email-root td,
.lovable-email-root th,
.lovable-email-root p,
.lovable-email-root span,
.lovable-email-root div {
  white-space: normal !important;
  word-break: break-word !important;
  overflow-wrap: anywhere !important;
}
</style>`;

export function normalizeEmailHtml(html: string): string {
  if (!html) return html;

  const cleanedHtml = html
    .replace(DIMENSION_ATTR_REGEX, '')
    .replace(/\sstyle=(['"])(.*?)\1/gi, (_match, quote: string, styleValue: string) => {
      const cleanedStyle = styleValue
        .replace(DIMENSION_STYLE_REGEX, ';')
        .replace(/;;+/g, ';')
        .replace(/^\s*;|;\s*$/g, '')
        .trim();

      return cleanedStyle ? ` style=${quote}${cleanedStyle}${quote}` : '';
    });

  return `${RESPONSIVE_EMAIL_STYLE}<div class="lovable-email-root">${cleanedHtml}</div>`;
}
