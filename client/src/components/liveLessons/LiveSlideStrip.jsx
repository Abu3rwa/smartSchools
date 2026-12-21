import React, { useEffect, useRef } from "react";
import "./LiveConsole.css";

/** The teacher's slide strip: jump to any slide and see what comes next. */
export default function LiveSlideStrip({ outline = [], currentIndex = 0, disabled = false, onJump }) {
  const currentRef = useRef(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [currentIndex]);
  if (!outline.length) return null;
  const next = outline[currentIndex + 1];
  return (
    <section className="live-control-card live-slide-strip" aria-label="Slides">
      <div className="live-slide-strip-head">
        <h2>Slides</h2>
        <span>Tap a slide to jump. A dot marks a question.</span>
      </div>
      <div className="live-slide-strip-row">
        {outline.map((slide) => {
          const current = slide.index === currentIndex;
          return (
            <button
              key={slide.index}
              ref={current ? currentRef : undefined}
              type="button"
              className={`live-slide-tile${current ? " current" : ""}`}
              aria-current={current ? "true" : undefined}
              aria-label={`Slide ${slide.index + 1}: ${slide.title}${slide.question ? " (question)" : ""}`}
              title={slide.title}
              disabled={disabled || current}
              onClick={() => onJump(slide.index)}
            >
              {slide.index + 1}
              {slide.question && <span className="live-slide-tile-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="live-slide-next">
        <span>NEXT</span>
        <strong dir="auto">
          {next ? `${next.index + 1}. ${next.title}${next.question ? " (question)" : ""}` : "End of lesson"}
        </strong>
      </div>
    </section>
  );
}
