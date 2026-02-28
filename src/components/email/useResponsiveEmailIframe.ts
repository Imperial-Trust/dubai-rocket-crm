import { useEffect, useState, type RefObject } from 'react';

const RESIZE_RETRY_DELAYS_MS = [80, 240, 700, 1500, 3000];

interface UseResponsiveEmailIframeOptions {
  iframeRef: RefObject<HTMLIFrameElement>;
  srcDoc: string;
}

export function useResponsiveEmailIframe({ iframeRef, srcDoc }: UseResponsiveEmailIframeOptions) {
  const [height, setHeight] = useState(280);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    let docResizeObserver: ResizeObserver | null = null;
    let frameResizeObserver: ResizeObserver | null = null;
    let rafId: number | null = null;
    let scheduled = false;
    const cleanups: Array<() => void> = [];
    const timeoutIds: number[] = [];

    const scheduleResize = () => {
      if (scheduled) return;
      scheduled = true;
      rafId = window.requestAnimationFrame(() => {
        scheduled = false;
        resizeToContent();
      });
    };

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
      fitViewport.style.setProperty('overflow-x', 'auto', 'important');
      fitViewport.style.setProperty('overflow-y', 'hidden', 'important');

      const frameWidth = iframe.clientWidth || iframe.getBoundingClientRect().width || fitViewport.clientWidth || 0;
      if (frameWidth <= 0) return;

      const textNodes = doc.querySelectorAll<HTMLElement>('p,span,div,a,td,th,li');
      textNodes.forEach((node) => {
        node.style.setProperty('white-space', 'normal', 'important');
        node.style.setProperty('overflow-wrap', 'anywhere', 'important');
        node.style.setProperty('word-break', 'break-word', 'important');
      });

      const mediaNodes = doc.querySelectorAll<HTMLElement>('img,svg,video,canvas,iframe');
      mediaNodes.forEach((node) => {
        node.style.setProperty('display', 'block', 'important');
        node.style.setProperty('max-width', '100%', 'important');
        node.style.setProperty('height', 'auto', 'important');
        node.style.setProperty('min-width', '0', 'important');

        if (node instanceof HTMLImageElement) {
          const isDataUri = /^data:/i.test(node.currentSrc || node.src || '');
          const oversizedImage = frameWidth > 0 && node.naturalWidth > frameWidth + 1;
          node.style.setProperty('width', oversizedImage || isDataUri ? '100%' : 'auto', 'important');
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

      const scale = Math.min(1, frameWidth / intrinsicWidth);

      fitContent.style.setProperty('transform', `scale(${scale})`);
      fitContent.style.setProperty('transform-origin', 'top left');
      fitContent.style.setProperty('width', `${intrinsicWidth}px`);
      fitContent.style.setProperty('max-width', 'none');

      const scaledHeight = Math.ceil(fitContent.getBoundingClientRect().height);
      const fallbackHeight = Math.ceil(Math.max(body.scrollHeight, docEl.scrollHeight) * scale);
      const nextHeight = Math.max(scaledHeight, fallbackHeight, 120);
      const targetHeight = nextHeight + 2;

      setHeight((prev) => (Math.abs(prev - targetHeight) > 1 ? targetHeight : prev));
    };

    const handleLoad = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;

      scheduleResize();
      RESIZE_RETRY_DELAYS_MS.forEach((delay) => {
        const id = window.setTimeout(scheduleResize, delay);
        timeoutIds.push(id);
      });

      const fitViewport = doc.querySelector<HTMLElement>('.lovable-email-fit-viewport');
      const fitContent = doc.querySelector<HTMLElement>('.lovable-email-fit-content');

      if (typeof ResizeObserver !== 'undefined') {
        docResizeObserver = new ResizeObserver(() => scheduleResize());
        docResizeObserver.observe(doc.documentElement);
        docResizeObserver.observe(doc.body);
        if (fitViewport) docResizeObserver.observe(fitViewport);
        if (fitContent) docResizeObserver.observe(fitContent);

        frameResizeObserver = new ResizeObserver(() => scheduleResize());
        frameResizeObserver.observe(iframe);
      }

      const images = Array.from(doc.querySelectorAll<HTMLImageElement>('img'));
      images.forEach((img) => {
        const rerender = () => scheduleResize();

        if (img.complete) {
          rerender();
        } else {
          img.addEventListener('load', rerender);
          img.addEventListener('error', rerender);
          cleanups.push(() => {
            img.removeEventListener('load', rerender);
            img.removeEventListener('error', rerender);
          });
        }

        if (typeof img.decode === 'function') {
          img.decode().then(rerender).catch(() => undefined);
        }
      });

      window.addEventListener('resize', scheduleResize);
      cleanups.push(() => window.removeEventListener('resize', scheduleResize));
    };

    iframe.addEventListener('load', handleLoad);

    return () => {
      iframe.removeEventListener('load', handleLoad);
      docResizeObserver?.disconnect();
      frameResizeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      timeoutIds.forEach((id) => window.clearTimeout(id));
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [iframeRef, srcDoc]);

  return { height };
}
