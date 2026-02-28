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
    let frameResizeObserver: ResizeObserver | null = null;
    let rafId: number | null = null;
    let scheduled = false;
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

      const frameWidth = iframe.clientWidth || iframe.getBoundingClientRect().width || fitViewport.clientWidth || 0;
      if (frameWidth <= 0) return;

      const textNodes = doc.querySelectorAll<HTMLElement>('p,span,div,a,td,th');
      textNodes.forEach((node) => {
        node.style.setProperty('overflow-wrap', 'anywhere', 'important');
        node.style.setProperty('word-break', 'break-word', 'important');
        if (node.tagName === 'TD' || node.tagName === 'TH') {
          node.style.setProperty('white-space', 'normal', 'important');
        }
      });

      const mediaNodes = doc.querySelectorAll<HTMLElement>('img,svg,video,canvas,iframe');
      mediaNodes.forEach((node) => {
        node.style.setProperty('display', 'block', 'important');
        node.style.setProperty('max-width', '100%', 'important');
        node.style.setProperty('height', 'auto', 'important');

        if (node instanceof HTMLImageElement) {
          const oversizedImage = frameWidth > 0 && node.naturalWidth > frameWidth + 1;
          node.style.setProperty('width', oversizedImage ? '100%' : 'auto', 'important');
          node.style.setProperty('object-fit', 'contain', 'important');
          return;
        }

        if (!(node instanceof HTMLIFrameElement)) {
          node.style.setProperty('width', 'auto', 'important');
        }
      });

      const tableNodes = doc.querySelectorAll<HTMLElement>('table');
      tableNodes.forEach((table) => {
        table.style.setProperty('width', '100%', 'important');
        table.style.setProperty('max-width', '100%', 'important');
        table.style.setProperty('table-layout', 'auto', 'important');
      });

      fitContent.style.setProperty('transform', 'none');
      fitContent.style.setProperty('width', 'max-content');
      fitContent.style.setProperty('max-width', 'none');

      const intrinsicWidth = Math.max(
        1,
        Math.ceil(
          Math.max(
            fitContent.scrollWidth,
            fitContent.getBoundingClientRect().width,
            body.scrollWidth,
            docEl.scrollWidth,
          ),
        ),
      );

      const availableWidth = Math.max(1, frameWidth - 2);
      const scale = Math.min(1, availableWidth / intrinsicWidth);

      fitContent.style.setProperty('transform', `scale(${scale})`);
      fitContent.style.setProperty('transform-origin', 'top left');
      fitContent.style.setProperty('width', `${intrinsicWidth}px`);
      fitContent.style.setProperty('max-width', 'none');
      fitViewport.style.setProperty('overflow-x', scale < 0.999 ? 'hidden' : 'auto');

      const scaledHeight = Math.ceil(fitContent.getBoundingClientRect().height);
      const fallbackHeight = Math.ceil(Math.max(body.scrollHeight, docEl.scrollHeight) * scale);
      const nextHeight = Math.max(scaledHeight, fallbackHeight);

      if (nextHeight > 0) {
        const targetHeight = nextHeight + 2;
        setHeight((prev) => (Math.abs(prev - targetHeight) > 1 ? targetHeight : prev));
      }
    };

    const scheduleResize = () => {
      if (scheduled) return;
      scheduled = true;
      rafId = window.requestAnimationFrame(() => {
        scheduled = false;
        resizeToContent();
      });
    };

    const handleLoad = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;

      scheduleResize();
      window.setTimeout(scheduleResize, 80);
      window.setTimeout(scheduleResize, 240);
      window.setTimeout(scheduleResize, 700);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => scheduleResize());
        resizeObserver.observe(doc.documentElement);

        frameResizeObserver = new ResizeObserver(() => scheduleResize());
        frameResizeObserver.observe(iframe);
      }

      const images = Array.from(doc.querySelectorAll('img'));
      images.forEach((img) => {
        const rerender = () => scheduleResize();
        img.addEventListener('load', rerender);
        img.addEventListener('error', rerender);
        cleanups.push(() => {
          img.removeEventListener('load', rerender);
          img.removeEventListener('error', rerender);
        });
      });

      window.addEventListener('resize', scheduleResize);
      cleanups.push(() => window.removeEventListener('resize', scheduleResize));
    };

    iframe.addEventListener('load', handleLoad);

    return () => {
      iframe.removeEventListener('load', handleLoad);
      resizeObserver?.disconnect();
      frameResizeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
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
