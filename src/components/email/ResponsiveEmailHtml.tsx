import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeEmailHtml } from '@/lib/normalizeEmailHtml';
import { cn } from '@/lib/utils';

interface ResponsiveEmailHtmlProps {
  html: string;
  className?: string;
}

export function ResponsiveEmailHtml({ html, className }: ResponsiveEmailHtmlProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);

  const normalizedHtml = useMemo(() => normalizeEmailHtml(html), [html]);

  const forceResponsiveLayout = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const containerWidth = container.clientWidth;
    const forceFullWidthMedia = containerWidth > 0 && containerWidth < 768;

    const allElements = content.querySelectorAll<HTMLElement>('*');
    allElements.forEach((element) => {
      element.style.maxWidth = '100%';
      element.style.minWidth = '0';
      element.style.boxSizing = 'border-box';
      if (element.style.overflowX === 'scroll' || element.style.overflowX === 'auto') {
        element.style.overflowX = 'hidden';
      }
    });

    const tables = content.querySelectorAll<HTMLTableElement>('table');
    tables.forEach((table) => {
      table.removeAttribute('width');
      table.style.width = '100%';
      table.style.maxWidth = '100%';
      table.style.tableLayout = 'fixed';
    });

    const mediaElements = content.querySelectorAll<HTMLElement>('img, svg, video, canvas, iframe');
    mediaElements.forEach((media) => {
      media.removeAttribute('width');
      media.removeAttribute('height');
      media.style.display = 'block';
      media.style.maxWidth = '100%';
      media.style.minWidth = '0';
      media.style.height = 'auto';
      media.style.boxSizing = 'border-box';

      if (media instanceof HTMLImageElement) {
        media.style.objectFit = 'contain';
        media.style.objectPosition = 'center';
        const intrinsicWidth = media.naturalWidth || media.width;

        if (forceFullWidthMedia || (containerWidth && intrinsicWidth > containerWidth)) {
          media.style.width = '100%';
        } else if (!media.style.width || /px|pt|em|rem|vw|vh/.test(media.style.width)) {
          media.style.width = 'auto';
        }
      } else {
        media.style.width = forceFullWidthMedia ? '100%' : '100%';
      }
    });
  }, []);

  const recalculateScale = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    forceResponsiveLayout();

    const availableWidth = container.clientWidth;
    const naturalWidth = content.scrollWidth;

    if (!availableWidth || !naturalWidth) {
      setScale(1);
      setScaledHeight(null);
      return;
    }

    const nextScale = naturalWidth > availableWidth ? availableWidth / naturalWidth : 1;
    const safeScale = Math.min(1, Math.max(nextScale, 0.01));

    setScale((prev) => (Math.abs(prev - safeScale) > 0.005 ? safeScale : prev));

    if (safeScale < 1) {
      const nextHeight = Math.ceil(content.scrollHeight * safeScale);
      setScaledHeight((prev) => (prev !== nextHeight ? nextHeight : prev));
    } else {
      setScaledHeight(null);
    }
  }, [forceResponsiveLayout]);

  useEffect(() => {
    const id = window.requestAnimationFrame(recalculateScale);
    return () => window.cancelAnimationFrame(id);
  }, [normalizedHtml, recalculateScale]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => recalculateScale());
    observer.observe(container);

    const content = contentRef.current;
    if (content) observer.observe(content);

    return () => observer.disconnect();
  }, [normalizedHtml, recalculateScale]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const images = Array.from(content.querySelectorAll('img'));
    const handleLoad = () => recalculateScale();

    images.forEach((img) => {
      if (!img.complete) {
        img.addEventListener('load', handleLoad);
        img.addEventListener('error', handleLoad);
      }
    });

    return () => {
      images.forEach((img) => {
        img.removeEventListener('load', handleLoad);
        img.removeEventListener('error', handleLoad);
      });
    };
  }, [normalizedHtml, recalculateScale]);

  return (
    <div ref={containerRef} className="w-full overflow-hidden">
      <div style={scaledHeight ? { height: `${scaledHeight}px` } : undefined}>
        <div
          ref={contentRef}
          className={cn('prose max-w-none overflow-x-hidden email-html-content', className)}
          style={scale < 1 ? { transform: `scale(${scale})`, transformOrigin: 'top left' } : undefined}
          dangerouslySetInnerHTML={{ __html: normalizedHtml }}
        />
      </div>
    </div>
  );
}
