import { useCallback, useEffect, useRef } from 'react';

const MIN_HEIGHT = 240;

/**
 * The email exactly as delivered, as tall as its content, so the page has one
 * scrollbar. The sandbox still blocks scripts, forms and pop-ups inside the
 * email; `allow-same-origin` alone only lets this page measure it.
 */
const EmailFrame = ({ html, title }) => {
  const frameRef = useRef(null);
  const observerRef = useRef(null);

  const fit = useCallback(() => {
    const frame = frameRef.current;
    const body = frame?.contentDocument?.body;
    if (!body) return;
    const measure = () => {
      if (!frame.isConnected) return;
      const style = frame.contentWindow.getComputedStyle(body);
      const margins = parseFloat(style.marginTop) + parseFloat(style.marginBottom);
      // The body's own height, not the document's: that never drops below the
      // height the frame already has, so the frame could only ever grow.
      const height = Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().height) + (margins || 0));
      // Room for a sideways scrollbar when an email is wider than the screen.
      const sideways = body.scrollWidth > frame.clientWidth ? 16 : 0;
      frame.style.height = `${Math.max(MIN_HEIGHT, height + sideways + 2)}px`;
    };
    measure();
    observerRef.current?.disconnect();
    // On the next frame: resizing the frame inside its own observer would loop.
    observerRef.current = new ResizeObserver(() => window.requestAnimationFrame(measure));
    observerRef.current.observe(body);
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return (
    <iframe
      ref={frameRef}
      className="rg-email-frame"
      title={title}
      sandbox="allow-same-origin"
      srcDoc={html}
      onLoad={fit}
    />
  );
};

export default EmailFrame;
