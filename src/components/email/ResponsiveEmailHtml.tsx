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

const IFRAME_FORCE_OVERRIDE_STYLES = `
  .lovable-email-fit-root,
  .lovable-email-fit-root * {
    box-sizing: border-box !important;
    max-width: 100% !important;
    min-width: 0 !important;
  }
`;

export function ResponsiveEmailHtml({ html, className }: ResponsiveEmailHtmlProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(280);

  const srcDoc = useMemo(() => {
    const safeHtml = normalizeEmailHtml(html);
    return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${IFRAME_BASE_STYLES}</style></head><body><div class="lovable-email-fit-root">${safeHtml}</div><style>${IFRAME_FORCE_OVERRIDE_STYLES}</style></body></html>`;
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
      const fitRoot = doc.querySelector<HTMLElement>('.lovable-email-fit-root') ?? body;

      body.style.setProperty('overflow-x', 'hidden', 'important');
      docEl.style.setProperty('overflow-x', 'hidden', 'important');

      const nodes = Array.from(doc.querySelectorAll<HTMLElement>('*'));
      nodes.forEach((node) => {
        node.style.setProperty('max-width', '100%', 'important');
        node.style.setProperty('min-width', '0', 'important');
        node.style.setProperty('box-sizing', 'border-box', 'important');

        if (node instanceof HTMLTableElement) {
          node.style.setProperty('width', '100%', 'important');
          node.style.setProperty('table-layout', 'fixed', 'important');
        }

        if (node instanceof HTMLImageElement || node instanceof HTMLVideoElement || node instanceof HTMLIFrameElement || node instanceof HTMLCanvasElement) {
          node.style.setProperty('display', 'block', 'important');
          node.style.setProperty('width', '100%', 'important');
          node.style.setProperty('max-width', '100%', 'important');
          node.style.setProperty('height', 'auto', 'important');
          node.style.setProperty('object-fit', 'contain', 'important');
        }
      });

      fitRoot.style.setProperty('transform', 'none');
      fitRoot.style.setProperty('transform-origin', 'top left');
      fitRoot.style.setProperty('width', '100%', 'important');
      fitRoot.style.setProperty('max-width', '100%', 'important');

      const frameWidth = iframe.clientWidth || iframe.getBoundingClientRect().width || 0;
      const contentWidth = Math.ceil(Math.max(body.scrollWidth, docEl.scrollWidth, fitRoot.scrollWidth));

      if (frameWidth > 0 && contentWidth > frameWidth + 1) {
        const scale = frameWidth / contentWidth;
        fitRoot.style.setProperty('transform', `scale(${scale})`);
        fitRoot.style.setProperty('transform-origin', 'top left');
        fitRoot.style.setProperty('width', `${100 / scale}%`, 'important');
        fitRoot.style.setProperty('max-width', `${100 / scale}%`, 'important');
      }

      const nextHeight = Math.ceil(
        Math.max(body.getBoundingClientRect().height, fitRoot.getBoundingClientRect().height),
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
