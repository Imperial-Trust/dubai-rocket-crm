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

  .lovable-email-fit-viewport {
    width: 100%;
    max-width: 100%;
    overflow: hidden;
  }

  .lovable-email-fit-content {
    display: inline-block;
    transform-origin: top left;
    will-change: transform;
  }
`;

export function ResponsiveEmailHtml({ html, className }: ResponsiveEmailHtmlProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(280);

  const srcDoc = useMemo(() => {
    const safeHtml = normalizeEmailHtml(html);
    return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${IFRAME_BASE_STYLES}</style></head><body><div class="lovable-email-fit-viewport"><div class="lovable-email-fit-content">${safeHtml}</div></div></body></html>`;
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

      const body = doc.body;
      const docEl = doc.documentElement;
      const fitViewport = doc.querySelector<HTMLElement>('.lovable-email-fit-viewport');
      const fitContent = doc.querySelector<HTMLElement>('.lovable-email-fit-content');
      if (!fitViewport || !fitContent) return;

      body.style.setProperty('overflow-x', 'hidden', 'important');
      docEl.style.setProperty('overflow-x', 'hidden', 'important');

      fitContent.style.setProperty('transform', 'none');
      fitContent.style.setProperty('width', 'max-content');
      fitContent.style.setProperty('max-width', 'none');

      const frameWidth = iframe.clientWidth || iframe.getBoundingClientRect().width || fitViewport.clientWidth || 0;
      const intrinsicWidth = Math.max(
        1,
        Math.ceil(
          Math.max(
            fitContent.scrollWidth,
            fitContent.getBoundingClientRect().width,
          ),
        ),
      );

      const scale = frameWidth > 0 ? Math.min(1, frameWidth / intrinsicWidth) : 1;

      fitContent.style.setProperty('transform', `scale(${scale})`);
      fitContent.style.setProperty('transform-origin', 'top left');
      fitContent.style.setProperty('width', `${intrinsicWidth}px`);
      fitContent.style.setProperty('max-width', 'none');

      const scaledHeight = Math.ceil(fitContent.getBoundingClientRect().height);
      const fallbackHeight = Math.ceil(Math.max(body.scrollHeight, docEl.scrollHeight) * scale);
      const nextHeight = Math.max(scaledHeight, fallbackHeight);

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
