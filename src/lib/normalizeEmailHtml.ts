const WIDTH_STYLE_REGEX = /(?:^|;)\s*(?:width|min-width|max-width)\s*:\s*[^;]+;?/gi;
const DIMENSION_ATTR_REGEX = /\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

const RESPONSIVE_EMAIL_STYLE = `<style>
.lovable-email-root,
.lovable-email-root * {
  box-sizing: border-box !important;
}

.lovable-email-root img,
.lovable-email-root svg,
.lovable-email-root video,
.lovable-email-root canvas,
.lovable-email-root iframe {
  max-width: 100% !important;
  height: auto !important;
}

.lovable-email-root table {
  max-width: 100% !important;
}

.lovable-email-root td,
.lovable-email-root th,
.lovable-email-root p,
.lovable-email-root span,
.lovable-email-root div {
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
        .replace(WIDTH_STYLE_REGEX, ';')
        .replace(/;;+/g, ';')
        .replace(/^\s*;|;\s*$/g, '')
        .trim();

      return cleanedStyle ? ` style=${quote}${cleanedStyle}${quote}` : '';
    });

  return `${RESPONSIVE_EMAIL_STYLE}<div class="lovable-email-root">${cleanedHtml}</div>`;
}


