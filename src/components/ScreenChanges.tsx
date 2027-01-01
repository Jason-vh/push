import { useLayoutEffect, useRef } from "react";
import { useLocation } from "wouter";

// Listening from the start rather than in an effect: the router has to hear about a change after this does,
// because React renders the new screen before the next listener runs.
let isThroughHistory = false;
window.addEventListener("popstate", () => {
  isThroughHistory = true;
});
// The router sends these when the app itself navigates.
for (const event of ["pushState", "replaceState"]) {
  window.addEventListener(event, () => {
    isThroughHistory = false;
  });
}

/**
 * A new screen starts at the top and animates in. Going back or forward through history shows the screen as it
 * was: the browser restores the scroll position, and on iOS the swipe has already shown a picture of it, so
 * animating it in would make it disappear and come back.
 */
export function ScreenChanges() {
  const [location] = useLocation();
  const previous = useRef(location);

  // Before the browser paints, so the start of the animation never shows.
  useLayoutEffect(() => {
    if (previous.current === location) return;
    previous.current = location;
    if (isThroughHistory) finishEntryAnimations();
    else window.scrollTo(0, 0);
  }, [location]);

  return null;
}

function finishEntryAnimations() {
  for (const animation of document.getAnimations()) {
    if (animation instanceof CSSAnimation && animation.animationName === "page-rise") {
      animation.finish();
    }
  }
}
