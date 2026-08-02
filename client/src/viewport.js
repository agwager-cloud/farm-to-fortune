const DESIGN_ASPECT = 16 / 9;
const KEYBOARD_HEIGHT_RATIO = 0.82;
const KEYBOARD_MIN_DROP = 90;
const KEYBOARD_OPEN_GRACE_MS = 650;
const KEYBOARD_RESET_HOLD_MS = 1500;
const PHONE_SHORT_SIDE_MAX = 600;
const TABLET_SHORT_SIDE_MAX = 1100;

let resizeCallback = null;
let animationFrame = 0;
let stableViewport = null;
let stableOrientation = null;
let lastEditableFocusAt = 0;
let forceKeyboardClosedUntil = 0;
const settleTimers = new Set();

function isEditableElement(element) {
  if (!(element instanceof HTMLElement)) return false;
  return element.matches("input, textarea, select") || element.isContentEditable;
}

function getOrientation() {
  return window.matchMedia?.("(orientation: portrait)")?.matches
    ? "portrait"
    : "landscape";
}

function getTouchProfile() {
  const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches;
  const finePointer = window.matchMedia?.("(pointer: fine)")?.matches;
  const touchCapable = navigator.maxTouchPoints > 0 || coarsePointer;
  const screenShortSide = Math.min(
    Number(window.screen?.width) || window.innerWidth,
    Number(window.screen?.height) || window.innerHeight
  );
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const ipadOS = platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const ipadUA = /iPad/i.test(ua);
  const androidTablet = /Android/i.test(ua) && screenShortSide > PHONE_SHORT_SIDE_MAX;
  const tabletLike = ipadOS || ipadUA || androidTablet;
  const phoneDevice = Boolean(touchCapable && screenShortSide <= PHONE_SHORT_SIDE_MAX);
  const tabletDevice = Boolean(
    touchCapable &&
      screenShortSide > PHONE_SHORT_SIDE_MAX &&
      screenShortSide <= TABLET_SHORT_SIDE_MAX &&
      (tabletLike || !finePointer)
  );

  return { touchCapable, phoneDevice, tabletDevice, screenShortSide };
}

function getVisibleViewport() {
  const viewport = window.visualViewport;
  const width = Math.max(
    1,
    Math.round(viewport?.width || document.documentElement.clientWidth || window.innerWidth)
  );
  const height = Math.max(
    1,
    Math.round(viewport?.height || document.documentElement.clientHeight || window.innerHeight)
  );

  return {
    width,
    height,
    offsetLeft: Math.round(viewport?.offsetLeft || 0),
    offsetTop: Math.round(viewport?.offsetTop || 0)
  };
}

function keyboardHasReducedViewport(visible) {
  if (!stableViewport) return false;
  const requiredDrop = Math.max(
    KEYBOARD_MIN_DROP,
    stableViewport.height * (1 - KEYBOARD_HEIGHT_RATIO)
  );
  return visible.height <= stableViewport.height - requiredDrop;
}

function measureViewport() {
  const visible = getVisibleViewport();
  const orientation = getOrientation();
  const activeElement = document.activeElement;
  const editableFocused = isEditableElement(activeElement);
  const { phoneDevice, tabletDevice } = getTouchProfile();

  if (!stableViewport || stableOrientation !== orientation) {
    stableViewport = { width: visible.width, height: visible.height };
    stableOrientation = orientation;
    forceKeyboardClosedUntil = 0;
  }

  const now = Date.now();
  const keyboardReduced = keyboardHasReducedViewport(visible);
  const keyboardOpeningGrace =
    editableFocused && now - lastEditableFocusAt < KEYBOARD_OPEN_GRACE_MS;
  const forcedClosed = now < forceKeyboardClosedUntil;

  // Only an actively focused editor can hold the compact keyboard layout open.
  // A blur/Done action forces the normal layout back immediately, even while
  // iOS is still animating or reporting an outdated visualViewport height.
  const keyboardCompactDevice = phoneDevice || tabletDevice;
  const keyboardActive = Boolean(
    keyboardCompactDevice &&
      !forcedClosed &&
      editableFocused &&
      (keyboardOpeningGrace || keyboardReduced)
  );

  if (!keyboardActive && !keyboardReduced) {
    stableViewport = { width: visible.width, height: visible.height };
  }

  // While the keyboard is closing, continue using the saved full viewport so
  // the Start screen cannot collapse into the temporary reduced viewport.
  const useStableViewport = keyboardActive || (forcedClosed && keyboardReduced);
  const layoutViewport = useStableViewport ? stableViewport : visible;
  const gameWidth = Math.min(
    layoutViewport.width,
    layoutViewport.height * DESIGN_ASPECT
  );
  const gameHeight = gameWidth / DESIGN_ASPECT;

  const root = document.documentElement;
  root.style.setProperty("--visual-width", `${visible.width}px`);
  root.style.setProperty("--visual-height", `${visible.height}px`);
  root.style.setProperty("--visual-offset-left", `${visible.offsetLeft}px`);
  root.style.setProperty("--visual-offset-top", `${visible.offsetTop}px`);
  root.style.setProperty("--app-width", `${layoutViewport.width}px`);
  root.style.setProperty("--app-height", `${layoutViewport.height}px`);
  root.style.setProperty("--game-width", `${gameWidth}px`);
  root.style.setProperty("--game-height", `${gameHeight}px`);

  document.body.classList.toggle("phone-device", phoneDevice);
  document.body.classList.toggle("tablet-device", tabletDevice);
  document.body.classList.toggle("portrait-device", orientation === "portrait");
  document.body.classList.toggle("keyboard-active", keyboardActive);
  document.body.classList.toggle(
    "compact-landscape",
    orientation === "landscape" && layoutViewport.height <= 600
  );

  resizeCallback?.({
    width: layoutViewport.width,
    height: layoutViewport.height,
    gameWidth,
    gameHeight,
    keyboardActive,
    phoneDevice,
    tabletDevice,
    portrait: orientation === "portrait",
    visibleWidth: visible.width,
    visibleHeight: visible.height
  });
}

function scheduleMeasure() {
  cancelAnimationFrame(animationFrame);
  animationFrame = requestAnimationFrame(measureViewport);
}

function scheduleSettledMeasurements() {
  for (const delay of [40, 100, 220, 450, 800, 1250, 1650]) {
    const timer = window.setTimeout(() => {
      settleTimers.delete(timer);
      scheduleMeasure();
    }, delay);
    settleTimers.add(timer);
  }
}

export function forceKeyboardLayoutReset() {
  forceKeyboardClosedUntil = Date.now() + KEYBOARD_RESET_HOLD_MS;
  lastEditableFocusAt = 0;
  scheduleMeasure();
  scheduleSettledMeasurements();
}

export function startViewportSync(onResize) {
  resizeCallback = typeof onResize === "function" ? onResize : null;
  measureViewport();
  scheduleSettledMeasurements();

  const handleViewportChange = () => {
    scheduleMeasure();
    scheduleSettledMeasurements();
  };

  const handleFocusIn = (event) => {
    if (isEditableElement(event.target)) {
      lastEditableFocusAt = Date.now();
      forceKeyboardClosedUntil = 0;
    }
    handleViewportChange();
  };

  const handleFocusOut = () => {
    forceKeyboardLayoutReset();
  };

  const handleOrientationChange = () => {
    stableViewport = null;
    stableOrientation = null;
    forceKeyboardClosedUntil = 0;
    handleViewportChange();
  };

  window.addEventListener("resize", handleViewportChange, { passive: true });
  window.addEventListener("orientationchange", handleOrientationChange, {
    passive: true
  });
  window.addEventListener("pageshow", handleViewportChange, { passive: true });
  window.addEventListener("focusin", handleFocusIn, { passive: true });
  window.addEventListener("focusout", handleFocusOut, { passive: true });
  window.visualViewport?.addEventListener("resize", handleViewportChange, {
    passive: true
  });
  window.visualViewport?.addEventListener("scroll", handleViewportChange, {
    passive: true
  });

  return () => {
    cancelAnimationFrame(animationFrame);
    for (const timer of settleTimers) window.clearTimeout(timer);
    settleTimers.clear();
    window.removeEventListener("resize", handleViewportChange);
    window.removeEventListener("orientationchange", handleOrientationChange);
    window.removeEventListener("pageshow", handleViewportChange);
    window.removeEventListener("focusin", handleFocusIn);
    window.removeEventListener("focusout", handleFocusOut);
    window.visualViewport?.removeEventListener("resize", handleViewportChange);
    window.visualViewport?.removeEventListener("scroll", handleViewportChange);
    document.body.classList.remove(
      "keyboard-active",
      "phone-device",
      "tablet-device",
      "portrait-device"
    );
    resizeCallback = null;
  };
}
