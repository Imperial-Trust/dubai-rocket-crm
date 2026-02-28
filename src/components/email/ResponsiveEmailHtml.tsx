import { useMemo, useRef } from 'react';
import { normalizeEmailHtml } from '@/lib/normalizeEmailHtml';
import { cn } from '@/lib/utils';
import { useResponsiveEmailIframe } from './useResponsiveEmailIframe';

interface ResponsiveEmailHtmlProps {
  html: string;
  className?: string;
}

const IFRAME_BASE_STYLES = `
  :root { color-scheme: light; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    max-width: 100%;
    overflow-x: hidden;
    overflow-y: hidden;
    background: transparent;
  }

  .lovable-email-fit-viewport {
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
  }

  .lovable-email-fit-content {
    display: inline-block;
    min-width: 100%;
    max-width: none;
    transform-origin: top left;
    will-change: transform;
  }
`;

export function ResponsiveEmailHtml({ html, className }: ResponsiveEmailHtmlProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const srcDoc = useMemo(() => {
    const safeHtml = normalizeEmailHtml(html);
    return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${IFRAME_BASE_STYLES}</style></head><body><div class="lovable-email-fit-viewport"><div class="lovable-email-fit-content">${safeHtml}</div></div></body></html>`;
  }, [html]);

  const { height } = useResponsiveEmailIframe({ iframeRef, srcDoc });

  return (
    <div className={cn('email-html-content w-full max-w-full overflow-x-auto', className)}>
      <iframe
        ref={iframeRef}
        srcDoc={srcDoc}
        title="Email content"
        className="w-full border-0 bg-transparent"
        style={{ height: `${height}px`, minHeight: '120px' }}
        scrolling="no"
        sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      />
    </div>
  );
}
