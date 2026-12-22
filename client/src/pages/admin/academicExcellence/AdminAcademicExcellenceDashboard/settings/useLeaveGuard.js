import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { UNSAFE_NavigationContext as NavigationContext } from "react-router-dom";

/**
 * Holds back anything that would drop unsaved edits until the person agrees:
 * links and buttons that change the route, the browser's Back and Forward,
 * and closing or reloading the page. The app uses BrowserRouter, which has no
 * built-in blocker.
 */
const useLeaveGuard = (dirty) => {
  const { navigator } = useContext(NavigationContext);
  const [pending, setPending] = useState(null);
  const allowed = useRef(false);

  useEffect(() => {
    if (!dirty) return undefined;
    allowed.current = false;

    const onBeforeUnload = (event) => {
      if (allowed.current) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const original = { push: navigator.push, replace: navigator.replace };
    const hold = (method) => (...args) => {
      const go = () => original[method].apply(navigator, args);
      if (allowed.current) go();
      else setPending(() => go);
    };
    Object.assign(navigator, { push: hold("push"), replace: hold("replace") });

    const here = window.history.state?.idx ?? 0;
    let returning = false;
    // Capture runs before the router's own listener, so it never sees the move.
    const onPopState = (event) => {
      if (allowed.current) return;
      if (returning) {
        returning = false;
        event.stopImmediatePropagation();
        return;
      }
      const delta = (event.state?.idx ?? here - 1) - here;
      if (delta === 0) return;
      event.stopImmediatePropagation();
      returning = true;
      window.history.go(-delta);
      setPending(() => () => window.history.go(delta));
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState, true);
    return () => {
      Object.assign(navigator, original);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState, true);
    };
  }, [dirty, navigator]);

  const guard = useCallback((action) => {
    if (dirty) setPending(() => action);
    else action();
  }, [dirty]);

  const stay = useCallback(() => setPending(null), []);
  const leave = () => {
    allowed.current = true;
    setPending(null);
    pending?.();
  };

  return { asking: Boolean(pending), guard, stay, leave };
};

export default useLeaveGuard;
