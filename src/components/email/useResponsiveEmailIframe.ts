import { useEffect, useState, type RefObject } from 'react';

const RETRY_DELAYS = [100, 300, 800, 1500, 3000];

interface UseResponsiveEmailIframeOptions {
  iframeRef: RefObject<HTMLIFrameElement>;
  srcDoc: string;
}

export function useResponsiveEmailIframe({ iframeRef, srcDoc }: UseResponsiveEmailIframeOptions) {
  const [height, setHeight] = useState(280);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let observer: ResizeObserver | null = null;
    let rafId: number | null = null;
    const timeoutIds: number[] = [];
    const cleanups: Array<() => void> = [];

    const measure = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;
      const h = Math.max(
        doc.body.scrollHeight,
        doc.documentElement.scrollHeight,
        doc.body.offsetHeight,
        120,
      );
      setHeight((prev) => (Math.abs(prev - h) > 1 ? h + 2 : prev));
    };

    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    const handleLoad = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;

      measure();
      RETRY_DELAYS.forEach((d) => {
        timeoutIds.push(window.setTimeout(scheduleMeasure, d));
      });

      // Observe body for size changes
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(scheduleMeasure);
        observer.observe(doc.body);
        observer.observe(doc.documentElement);
      }

      // Watch images loading
      const imgs = doc.querySelectorAll<HTMLImageElement>('img');
      imgs.forEach((img) => {
        if (!img.complete) {
          const cb = () => scheduleMeasure();
          img.addEventListener('load', cb);
          img.addEventListener('error', cb);
          cleanups.push(() => {
            img.removeEventListener('load', cb);
            img.removeEventListener('error', cb);
          });
        }
      });

      // Window resize
      window.addEventListener('resize', scheduleMeasure);
      cleanups.push(() => window.removeEventListener('resize', scheduleMeasure));
    };

    iframe.addEventListener('load', handleLoad);

    return () => {
      iframe.removeEventListener('load', handleLoad);
      observer?.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      timeoutIds.forEach(clearTimeout);
      cleanups.forEach((fn) => fn());
    };
  }, [iframeRef, srcDoc]);

  return { height };
}
