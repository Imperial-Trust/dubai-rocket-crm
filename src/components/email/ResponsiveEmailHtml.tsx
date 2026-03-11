import { useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { useResponsiveEmailIframe } from './useResponsiveEmailIframe';

interface ResponsiveEmailHtmlProps {
  html: string;
  className?: string;
}

const IFRAME_DOCUMENT_TEMPLATE = (emailHtml: string) => `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    :root { color-scheme: light; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      overflow-x: hidden;
      background: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      color: #1a1a1a;
      -webkit-text-size-adjust: 100%;
    }
    .email-canvas {
      max-width: 100%;
      width: 100%;
      margin: 0;
      padding: 0;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    /* Image wrapper pattern */
    .email-image-wrapper {
      width: 100%;
      overflow: hidden;
      border-radius: 0;
      margin: 0;
      padding: 0;
    }
    .email-image-wrapper img,
    img {
      display: block;
      width: 100% !important;
      height: auto !important;
      max-width: 100% !important;
      object-fit: cover;
      border-radius: 0;
    }
    /* Responsive tables */
    table {
      max-width: 100% !important;
      border-collapse: collapse;
    }
    td, th {
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    div, p, span, a, li, blockquote, section, article, header, footer, main, nav {
      max-width: 100% !important;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    a { color: #1a73e8; }
  </style>
</head>
<body>
  <div class="email-canvas">${emailHtml}</div>
</body>
</html>`;

export function ResponsiveEmailHtml({ html, className }: ResponsiveEmailHtmlProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const srcDoc = useMemo(() => {
    if (!html) return '';
    // Strip fixed width/height attributes
    let cleaned = html.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    // Strip inline width/height/max-height styles
    cleaned = cleaned.replace(/\sstyle=(['"])(.*?)\1/gi, (_match, quote: string, styleValue: string) => {
      const cleanedStyle = styleValue
        .replace(/(?:^|;)\s*(?:width|min-width|max-width|height|min-height|max-height)\s*:\s*[^;]+;?/gi, ';')
        .replace(/(?:^|;)\s*white-space\s*:\s*nowrap\s*;?/gi, ';')
        .replace(/;;+/g, ';')
        .replace(/^\s*;|;\s*$/g, '')
        .trim();
      return cleanedStyle ? ` style=${quote}${cleanedStyle}${quote}` : '';
    });
    // Wrap all <img> tags in .email-image-wrapper divs
    cleaned = cleaned.replace(/(<img\b[^>]*\/?>)/gi, '<div class="email-image-wrapper">$1</div>');
    return IFRAME_DOCUMENT_TEMPLATE(cleaned);
  }, [html]);

  const { height } = useResponsiveEmailIframe({ iframeRef, srcDoc });

  return (
    <div
      className={cn('w-full overflow-x-hidden', className)}
      style={{ maxWidth: '100vw' }}
    >
      <iframe
        ref={iframeRef}
        srcDoc={srcDoc}
        title="Email content"
        style={{
          width: '100%',
          maxWidth: '100vw',
          border: 0,
          display: 'block',
          overflow: 'hidden',
          height: `${height}px`,
          minHeight: '120px',
        }}
        scrolling="no"
        sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-top-navigation-by-user-activation"
      />
    </div>
  );
}
