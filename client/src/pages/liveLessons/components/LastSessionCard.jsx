import { useEffect, useState } from "react";
import api from "../../../config/api";

/**
 * "Last time" for the lesson about to start: the teacher's own note and the slides the class found
 * hardest, so the next lesson starts from what the last one showed.
 */
export default function LastSessionCard({ lessonId }) {
  const [card, setCard] = useState(null);

  useEffect(() => {
    if (!lessonId) return undefined;
    let cancelled = false;
    setCard(null);
    api.get(`/live/lessons/${lessonId}/last-session`)
      .then((response) => {
        if (!cancelled) setCard(response.data?.data?.card || null);
      })
      .catch(() => {
        // Optional context: a failed read leaves the dialog as it was.
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  if (!card) return null;
  return (
    <aside className="live-last-session" aria-label="Last time you taught this lesson">
      <strong>
        Last time{card.endedAt ? ` (${new Date(card.endedAt).toLocaleDateString()})` : ""}
      </strong>
      {card.note && <p dir="auto">{card.note}</p>}
      {card.weakSlides.length > 0 && (
        <ul>
          {card.weakSlides.map((slide) => (
            <li key={slide.index}>
              Slide {slide.index + 1}, <span dir="auto">{slide.title}</span>: {slide.percentCorrect}% correct
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
