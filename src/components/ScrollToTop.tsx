import { useEffect, useRef } from "react";
import { useLocation } from "wouter";

/** Starts each new screen at the top, and leaves going back to the browser, which remembers the position. */
export function ScrollToTop() {
  const [location] = useLocation();
  const previous = useRef(location);
  const wentBack = useRef(false);

  useEffect(() => {
    const onPopState = () => {
      wentBack.current = true;
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (previous.current === location) return;
    previous.current = location;
    if (!wentBack.current) window.scrollTo(0, 0);
    wentBack.current = false;
  }, [location]);

  return null;
}
