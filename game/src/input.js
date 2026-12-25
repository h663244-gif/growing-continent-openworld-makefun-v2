// input.js — keyboard state and one-shot key actions.
//
// Held keys (movement, sprint) are polled every frame; tapped keys
// (interact, panels, photo) queue as actions the main loop drains, so a
// tap between frames is never lost. Touch gets a simple virtual stick
// and buttons, enough to roam and quest on a phone.

const held = new Set();
const tapped = [];

/** Keys that must not scroll the page or steal browser shortcuts. */
const PREVENT_DEFAULT = new Set([
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab",
]);

let touchVector = { x: 0, y: 0 };
let touchInteract = false;

/** Attach listeners. Call once at boot. */
export function initInput(canvas) {
  window.addEventListener("keydown", (event) => {
    if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
    if (!event.repeat) tapped.push(event.code);
    held.add(event.code);
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.code);
  });
  window.addEventListener("blur", () => held.clear());
  initTouch(canvas);
}

/** Is a key currently held down? */
export function isHeld(code) {
  return held.has(code);
}

/** Drain tapped key codes since the last frame. */
export function drainTaps() {
  const out = tapped.slice();
  tapped.length = 0;
  return out;
}

/**
 * Movement vector from WASD/arrows/touch, normalised so diagonals are
 * not faster. Returns {x, y, sprint}.
 */
export function movementVector() {
  let x = 0;
  let y = 0;
  if (held.has("KeyA") || held.has("ArrowLeft")) x -= 1;
  if (held.has("KeyD") || held.has("ArrowRight")) x += 1;
  if (held.has("KeyW") || held.has("ArrowUp")) y -= 1;
  if (held.has("KeyS") || held.has("ArrowDown")) y += 1;
  if (touchVector.x !== 0 || touchVector.y !== 0) {
    x += touchVector.x;
    y += touchVector.y;
  }
  const length = Math.hypot(x, y);
  if (length > 1) {
    x /= length;
    y /= length;
  }
  return {
    x,
    y,
    sprint: held.has("ShiftLeft") || held.has("ShiftRight"),
  };
}

/** Touch: left half drags a stick, right-side tap interacts. */
function initTouch(canvas) {
  if (!canvas || !("ontouchstart" in window)) return;
  let stickId = null;
  let origin = null;
  canvas.addEventListener("touchstart", (event) => {
    for (const touch of event.changedTouches) {
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      if (x < rect.width / 2 && stickId === null) {
        stickId = touch.identifier;
        origin = { x: touch.clientX, y: touch.clientY };
      } else {
        touchInteract = true;
        tapped.push("KeyE");
      }
    }
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener("touchmove", (event) => {
    for (const touch of event.changedTouches) {
      if (touch.identifier !== stickId || !origin) continue;
      const dx = (touch.clientX - origin.x) / 52;
      const dy = (touch.clientY - origin.y) / 52;
      const length = Math.hypot(dx, dy);
      const scale = length > 1 ? 1 / length : 1;
      touchVector = { x: dx * scale, y: dy * scale };
    }
    event.preventDefault();
  }, { passive: false });
  const end = (event) => {
    for (const touch of event.changedTouches) {
      if (touch.identifier === stickId) {
        stickId = null;
        origin = null;
        touchVector = { x: 0, y: 0 };
      }
    }
  };
  canvas.addEventListener("touchend", end);
  canvas.addEventListener("touchcancel", end);
}

/** Was the touch interact button tapped since last check? */
export function consumeTouchInteract() {
  const value = touchInteract;
  touchInteract = false;
  return value;
}
