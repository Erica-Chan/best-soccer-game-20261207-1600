// Keyboard + mouse input. The game reads this one object every frame:
// held keys, keys pressed since the last frame, and the mouse position in
// canvas coordinates. Edge detection (justPressed) lives here so the
// simulation never has to track key-down bookkeeping itself.

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 640, y: 360, down: false, clicked: false, clickX: 640, clickY: 360 };

  const codeOf = (e) => e.code;

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) pressed.add(codeOf(e));
    held.add(codeOf(e));
  }

  function onKeyUp(e) {
    held.delete(codeOf(e));
  }

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  }

  function onMouseMove(e) {
    const p = toCanvas(e);
    mouse.x = p.x;
    mouse.y = p.y;
  }

  function onMouseDown(e) {
    const p = toCanvas(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.clicked = true;
    mouse.clickX = p.x;
    mouse.clickY = p.y;
  }

  function onMouseUp() {
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  // Movement vector from WASD or the arrow keys, normalised.
  function moveVector() {
    let x = 0;
    let y = 0;
    if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1;
    if (held.has('KeyD') || held.has('ArrowRight')) x += 1;
    if (held.has('KeyW') || held.has('ArrowUp')) y -= 1;
    if (held.has('KeyS') || held.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.hypot(x, y);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  return {
    held,
    mouse,
    isDown(code) {
      return held.has(code);
    },
    // True only on the frame the key went down.
    justPressed(code) {
      return pressed.has(code);
    },
    moveVector,
    sprinting() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },
    charging() {
      return held.has('Space');
    },
    // Call once per frame, after the game has read the edges.
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
    },
  };
}
