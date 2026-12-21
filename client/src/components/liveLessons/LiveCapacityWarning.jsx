import { useEffect, useState } from "react";
import api from "../../config/api";

/**
 * Warns a teacher who is about to go live when the server already carries as many classes as it
 * was load tested for. It warns and does not block: the teacher decides whether to start.
 */
export default function LiveCapacityWarning({ sessionId = "" }) {
  const [capacity, setCapacity] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      api.get("/live/capacity", { params: sessionId ? { sessionId } : {} })
        .then((response) => {
          if (!cancelled) setCapacity(response.data?.data || null);
        })
        .catch(() => {
          // The warning is advice only; when it can't be read the teacher starts as usual.
        });
    };
    check();
    const timer = window.setInterval(check, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [sessionId]);

  if (!capacity?.full) return null;
  return (
    <div className="live-capacity-warning" role="alert">
      <strong>{capacity.classes} classes are live right now, the most this server is set up for.</strong>
      <span>
        If you start now, lessons may lag for everyone. Waiting a few minutes, or starting once a
        class ends, keeps every lesson smooth.
      </span>
    </div>
  );
}
