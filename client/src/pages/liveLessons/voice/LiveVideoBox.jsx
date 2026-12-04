import { useCallback, useRef, useState } from "react";
import { HiOutlineArrowsPointingIn, HiOutlineArrowsPointingOut, HiOutlineEyeSlash, HiOutlineSquares2X2, HiOutlineVideoCamera } from "react-icons/hi2";
import { useFeatureNamespaces } from "../../../i18n/useFeatureNamespaces";
import "./LiveVideoBox.css";

const CORNERS = ["be", "bs", "te", "ts"];
const CORNER_STORAGE_KEY = "liveLessonVideo.corner";
const DEFAULT_CORNER = "be";

const readCorner = () => {
  try {
    const stored = window.localStorage.getItem(CORNER_STORAGE_KEY);
    return CORNERS.includes(stored) ? stored : DEFAULT_CORNER;
  } catch {
    return DEFAULT_CORNER;
  }
};

const saveCorner = (corner) => {
  try {
    window.localStorage.setItem(CORNER_STORAGE_KEY, corner);
  } catch {
    // Storage can be blocked; the box still moves for this page.
  }
};

// Floating video box over the slides. It lives inside the presentation element so it stays
// visible in fullscreen, and it is never inside the slide's keyed subtree, so slide changes
// cannot remount a camera. Corner is remembered per device.
const LiveVideoBox = ({ role, tiles, footer = null, fullscreen = false }) => {
  const { t } = useFeatureNamespaces("liveLessonVoice");
  const [corner, setCorner] = useState(readCorner);
  const [hidden, setHidden] = useState(false);
  // Students start collapsed to one small tile so the box cannot cover their answer controls;
  // the teacher starts expanded because the box is the whole point of their view.
  const [collapsed, setCollapsed] = useState(role === "student");
  const [drag, setDrag] = useState(null);
  const boxRef = useRef(null);

  const chooseCorner = useCallback((next) => {
    setCorner(next);
    saveCorner(next);
  }, []);

  const cycleCorner = () => {
    const index = CORNERS.indexOf(corner);
    chooseCorner(CORNERS[(index + 1) % CORNERS.length]);
  };

  const beginDrag = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target?.closest?.("button")) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({ pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dx: 0, dy: 0 });
  };

  const moveDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    setDrag({ ...drag, dx: event.clientX - drag.startX, dy: event.clientY - drag.startY });
  };

  // Snap to the corner nearest to where the pointer let go. The horizontal side is logical,
  // so the same drag on an Arabic page lands where the teacher expects.
  const endDrag = (event) => {
    if (!drag) return;
    const parent = boxRef.current?.offsetParent;
    if (parent) {
      const rect = parent.getBoundingClientRect();
      const vertical = event.clientY < rect.top + rect.height / 2 ? "t" : "b";
      const onLeft = event.clientX < rect.left + rect.width / 2;
      const rtl = window.getComputedStyle(parent).direction === "rtl";
      const onStart = rtl ? !onLeft : onLeft;
      chooseCorner(`${vertical}${onStart ? "s" : "e"}`);
    }
    setDrag(null);
  };

  const mini = role === "student" && collapsed;
  const boxClass = [
    "live-video-box",
    `corner-${corner}`,
    hidden ? "hidden" : "",
    collapsed ? "collapsed" : "",
    mini ? "mini" : "",
    fullscreen ? "fullscreen" : "",
    drag ? "dragging" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (hidden) {
    return (
      <div className={`${boxClass}`} ref={boxRef}>
        <button
          type="button"
          className="live-video-box-show"
          aria-label={t("video.box.show")}
          title={t("video.box.show")}
          onClick={() => setHidden(false)}
        >
          <HiOutlineVideoCamera aria-hidden="true" />
          <span>{t("video.box.show")}</span>
        </button>
      </div>
    );
  }

  return (
    <section
      className={boxClass}
      ref={boxRef}
      aria-label={role === "teacher" ? t("video.box.title") : t("video.box.studentTitle")}
      style={drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
    >
      <header
        className="live-video-box-head"
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <span className="live-video-box-title">
          <HiOutlineVideoCamera aria-hidden="true" />
          {role === "teacher" ? t("video.box.title") : t("video.box.studentTitle")}
        </span>
        <span className="live-video-box-actions">
          {!mini && (
            <button
              type="button"
              className="live-video-box-icon"
              aria-label={t("video.box.move")}
              title={t("video.box.move")}
              onClick={cycleCorner}
            >
              <HiOutlineSquares2X2 aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="live-video-box-icon"
            aria-label={collapsed ? t("video.box.expand") : t("video.box.collapse")}
            title={collapsed ? t("video.box.expand") : t("video.box.collapse")}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <HiOutlineArrowsPointingOut aria-hidden="true" /> : <HiOutlineArrowsPointingIn aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="live-video-box-icon"
            aria-label={t("video.box.hide")}
            title={t("video.box.hide")}
            onClick={() => setHidden(true)}
          >
            <HiOutlineEyeSlash aria-hidden="true" />
          </button>
        </span>
      </header>
      {mini ? (
        tiles.length > 0 && (
          <div className="live-video-box-tiles single">
            <div className="live-video-box-cell" key={tiles[0].key}>
              {tiles[0].node}
            </div>
          </div>
        )
      ) : (
        !collapsed && (
          <>
            <div className={`live-video-box-tiles${tiles.length === 1 ? " single" : ""}`}>
              {tiles.map((tile) => (
                <div className="live-video-box-cell" key={tile.key}>
                  {tile.node}
                </div>
              ))}
              {tiles.length === 0 && <p className="live-video-box-empty">{t("video.box.empty")}</p>}
            </div>
            {footer && <div className="live-video-box-footer">{footer}</div>}
          </>
        )
      )}
    </section>
  );
};

export default LiveVideoBox;
