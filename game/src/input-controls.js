// Unified controls: keyboard (arrows/WASD + throttle), mouse hold-drag
// steering with wheel throttle, and touch drag steering with on-screen
// throttle buttons. Everything funnels into one input object the flight
// model reads, so every device flies the same aeroplane.

import { clamp } from './config.js';

export function createInput(canvas, hooks) {
  const keys = new Set();
  const input = {
    pitch: 0, bank: 0, throttleDelta: 0,
    dropPressed: false, usingTouch: false, pointerSteer: null,
  };
  let dragStart = null;
  let lastPointer = null;

  const onKeyDown = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    hooks.onFirstGesture();
    if (e.code === 'Space') input.dropPressed = true;
    if (e.code === 'KeyP' || e.code === 'Escape') hooks.onPause();
    if (e.code === 'KeyR') hooks.onRestart();
    if (e.code === 'KeyM') hooks.onMute();
    if (e.code === 'Enter' && hooks.isFinished()) hooks.onRestart();
  };
  const onKeyUp = (e) => keys.delete(e.code);

  const pointerPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * 1280,
      y: (e.clientY - rect.top) / rect.height * 800,
    };
  };

  const onPointerDown = (e) => {
    hooks.onFirstGesture();
    const pos = pointerPos(e);
    if (e.pointerType === 'touch') input.usingTouch = true;
    // On-screen buttons (drawn by hud-instruments): throttle + / −, drop.
    if (pos.x < 150 && pos.y > 560 && pos.y < 660) { input.touchThrottle = 1; return; }
    if (pos.x < 150 && pos.y >= 660) { input.touchThrottle = -1; return; }
    if (pos.x > 1130 && pos.y > 560 && pos.y < 660) { input.dropPressed = true; return; }
    if (hooks.isFinished()) { hooks.onRestart(); return; }
    dragStart = pos;
    lastPointer = pos;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragStart) return;
    lastPointer = pointerPos(e);
  };
  const onPointerUp = () => { dragStart = null; lastPointer = null; input.touchThrottle = 0; };
  const onWheel = (e) => {
    hooks.onFirstGesture();
    input.wheelThrottle = (input.wheelThrottle || 0) - Math.sign(e.deltaY) * 0.09;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: true });

  // Fold devices into flight axes once per frame.
  input.poll = function pollInput() {
    let pitch = 0, bank = 0, throttleDelta = 0;
    if (keys.has('ArrowUp') || keys.has('KeyS')) pitch -= 1;      // push: nose down
    if (keys.has('ArrowDown')) pitch += 1;                        // pull: nose up
    if (keys.has('KeyW')) throttleDelta += 0.85;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 0.85;
    if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 0.85;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) bank -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) bank += 1;
    // S doubles as throttle-down only when not also pitching with arrows held:
    if (keys.has('KeyS') && !keys.has('ArrowUp') && !keys.has('ArrowDown')) {
      pitch = 0; throttleDelta -= 0.85;
    }
    if (dragStart && lastPointer) {
      bank = clamp((lastPointer.x - dragStart.x) / 170, -1, 1);
      pitch = clamp((lastPointer.y - dragStart.y) / 150, -1, 1); // drag down = pull up
    }
    if (input.touchThrottle) throttleDelta += input.touchThrottle * 0.9;
    input.pitch = pitch;
    input.bank = bank;
    input.throttleDelta = throttleDelta;
    if (input.wheelThrottle) {
      input.throttleSetDelta = input.wheelThrottle;
      input.wheelThrottle = 0;
    } else input.throttleSetDelta = 0;
    return input;
  };
  input.consumeDrop = () => { const d = input.dropPressed; input.dropPressed = false; return d; };
  return input;
}
