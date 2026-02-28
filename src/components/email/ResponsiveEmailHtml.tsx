import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeEmailHtml } from '@/lib/normalizeEmailHtml';
import { cn } from '@/lib/utils';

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
    background: transparent;
  }

  * {
    box-sizing: border-box;
    max-width: 100% !important;
    min-width: 0 !important;
  }

  img, svg, video, canvas, iframe {
    display: block !important;
    width: 100% !important;
    max-width: 100% !important;
    height: auto !important;
    object-fit: contain !important;
  }

  table {
    width: 100% !important;
    max-width: 100% !important;
    table-layout: fixed !important;
    border-collapse: collapse;
  }

  td, th, p, span, div, a {
    word-break: break-word !important;
    overflow-wrap: anywhere !important;
    white-space: normal !important;
  }
`;

export function ResponsiveEmailHtml({ html, className }: ResponsiveEmailHtmlProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(280);

  const srcDoc = useMemo(() => {
    const safeHtml = normalizeEmailHtml(html);
    return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${IFRAME_BASE_STYLES}</style></head><body>${safeHtml}</body></html>`;
  }, [html]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    const cleanups: Array<() => void> = [];

    const resizeToContent = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;

      const media = doc.querySelectorAll<HTMLElement>('img, svg, video, canvas, iframe, table');
      media.forEach((node) => {
        node.style.maxWidth = '100%';
        node.style.minWidth = '0';
        node.style.boxSizing = 'border-box';
        if (node instanceof HTMLImageElement) {
          node.style.width = '100%';
          node.style.height = 'auto';
          node.style.objectFit = 'contain';
        }
      });

      const nextHeight = Math.ceil(
        Math.max(
          doc.body.scrollHeight,
          doc.documentElement?.scrollHeight ?? 0,
          doc.body.offsetHeight,
          doc.documentElement?.offsetHeight ?? 0,
        ),
      );

      if (nextHeight > 0) setHeight(nextHeight + 2);
    };

    const handleLoad = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;

      resizeToContent();
      window.setTimeout(resizeToContent, 80);
      window.setTimeout(resizeToContent, 240);
      window.setTimeout(resizeToContent, 700);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => resizeToContent());
        resizeObserver.observe(doc.body);
      }

      mutationObserver = new MutationObserver(() => resizeToContent());
      mutationObserver.observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
      });

      const images = Array.from(doc.querySelectorAll('img'));
      images.forEach((img) => {
        const rerender = () => resizeToContent();
        img.addEventListener('load', rerender);
        img.addEventListener('error', rerender);
        cleanups.push(() => {
          img.removeEventListener('load', rerender);
          img.removeEventListener('error', rerender);
        });
      });
    };

    iframe.addEventListener('load', handleLoad);

    return () => {
      iframe.removeEventListener('load', handleLoad);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [srcDoc]);

  return (
    <div className={cn('w-full overflow-hidden', className)}>
      <iframe
        ref={iframeRef}
        srcDoc={srcDoc}
        title="Email content"
        className="w-full border-0 bg-transparent"
        style={{ height: `${height}px` }}
        scrolling="no"
        sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      />
    </div>
  );
}
