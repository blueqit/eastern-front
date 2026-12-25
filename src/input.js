// Unified input: keyboard + mouse (pointer lock) for desktop, virtual joystick and
// touch buttons for mobile.
import { clamp } from './rng.js';

export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas;
    this.touchRoot = touchRoot;
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.fire = false;
    this.fireEdge = false;
    this.aim = false;
    this._aimToggle = false;
    this.jumpEdge = false;
    this.reloadEdge = false;
    this.grenadeEdge = false;
    this.swapEdge = false;
    this.crouchEdge = false;
    this.slotEdge = null;
    this.pauseEdge = false;
    this.joyX = 0;
    this.joyY = 0;
    this.locked = false;
    this.wasLocked = false;
    this.touchMode = false;
    this.enabled = false;
    this.onLockLost = null;
    this.onFirstGesture = null;
    this._joyId = null;
    this._lookId = null;
    this._lookX = 0;
    this._lookY = 0;
    this._joyCenter = { x: 0, y: 0 };
    this._bind();
  }

  _bind() {
    const canvas = this.canvas;
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.enabled) e.preventDefault();
      if (!this.enabled) return;
      this.keys.add(e.code);
      if (e.repeat) return;
      switch (e.code) {
        case 'Space': this.jumpEdge = true; break;
        case 'KeyR': this.reloadEdge = true; break;
        case 'KeyG': this.grenadeEdge = true; break;
        case 'KeyQ': case 'Tab': this.swapEdge = true; break;
        case 'KeyC': case 'ControlLeft': case 'ControlRight': this.crouchEdge = true; break;
        case 'KeyP': this.pauseEdge = true; break;
        case 'Escape': this.pauseEdge = true; break;
        case 'Digit1': this.slotEdge = 1; break;
        case 'Digit2': this.slotEdge = 2; break;
        case 'Digit3': this.slotEdge = 3; break;
        case 'Digit4': this.slotEdge = 4; break;
        case 'Digit5': this.slotEdge = 5; break;
        case 'KeyX': this.swapEdge = true; break;
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.fire = false;
      this.aim = false;
    });

    // mouse
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touchMode) return;
      if (this.onFirstGesture) this.onFirstGesture();
      if (e.button === 0) {
        this.fire = true;
        this.fireEdge = true;
      } else if (e.button === 2) {
        this.aim = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      else if (e.button === 2 && !this.touchMode) this.aim = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || this.touchMode || !this.locked) return;
      this.lookDX += e.movementX || 0;
      this.lookDY += e.movementY || 0;
    });
    canvas.addEventListener('wheel', (e) => {
      if (!this.enabled || this.touchMode) return;
      this.swapEdge = true;
    }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      const was = this.wasLocked;
      this.locked = document.pointerLockElement === canvas;
      this.wasLocked = this.locked;
      if (was && !this.locked && this.enabled && this.onLockLost) this.onLockLost();
    });

    // canvas click -> capture mouse on desktop
    canvas.addEventListener('click', () => {
      if (this.enabled && !this.touchMode && !this.locked) this.requestLock();
    });

    this._bindTouch();
  }

  _bindTouch() {
    const root = this.touchRoot;
    if (!root) return;
    const joyZone = root.querySelector('#joy-zone');
    const joyBase = root.querySelector('#joy-base');
    const knob = root.querySelector('#joy-knob');
    const R = 46;
    if (joyZone) {
      const move = (e) => {
        if (e.pointerId !== this._joyId) return;
        const dx = e.clientX - this._joyCenter.x;
        const dy = e.clientY - this._joyCenter.y;
        const d = Math.hypot(dx, dy);
        const k = d > R ? R / d : 1;
        const ox = dx * k, oy = dy * k;
        this.joyX = clamp(ox / R, -1, 1);
        this.joyY = clamp(oy / R, -1, 1);
        if (knob) knob.style.transform = `translate(${ox}px, ${oy}px)`;
      };
      joyZone.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this._joyId = e.pointerId;
        try { joyZone.setPointerCapture(e.pointerId); } catch {}
        const rect = (joyBase || joyZone).getBoundingClientRect();
        // joystick base is fixed; use its centre so the stick stays predictable
        this._joyCenter.x = rect.left + rect.width / 2;
        this._joyCenter.y = rect.top + rect.height / 2;
        move(e);
      });
      joyZone.addEventListener('pointermove', move);
      const end = (e) => {
        if (e.pointerId !== this._joyId) return;
        this._joyId = null;
        this.joyX = 0;
        this.joyY = 0;
        if (knob) knob.style.transform = 'translate(0px, 0px)';
      };
      joyZone.addEventListener('pointerup', end);
      joyZone.addEventListener('pointercancel', end);
    }

    // look by dragging on the canvas
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled || !this.touchMode || e.pointerType === 'mouse') return;
      if (e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.45) return; // joystick area
      this._lookId = e.pointerId;
      this._lookX = e.clientX;
      this._lookY = e.clientY;
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._lookId) return;
      const dx = e.clientX - this._lookX;
      const dy = e.clientY - this._lookY;
      this._lookX = e.clientX;
      this._lookY = e.clientY;
      this.lookDX += dx * 1.5;
      this.lookDY += dy * 1.5;
    });
    const endLook = (e) => {
      if (e.pointerId === this._lookId) this._lookId = null;
    };
    this.canvas.addEventListener('pointerup', endLook);
    this.canvas.addEventListener('pointercancel', endLook);

    root.querySelectorAll('.tbtn').forEach((btn) => {
      const act = btn.dataset.act;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.enabled) return;
        try { btn.setPointerCapture(e.pointerId); } catch {}
        btn.classList.add('active');
        if (this.onFirstGesture) this.onFirstGesture();
        switch (act) {
          case 'fire': this.fire = true; this.fireEdge = true; break;
          case 'aim': this._aimToggle = !this._aimToggle; this.aim = this._aimToggle; break;
          case 'reload': this.reloadEdge = true; break;
          case 'crouch': this.crouchEdge = true; break;
          case 'jump': this.jumpEdge = true; break;
          case 'grenade': this.grenadeEdge = true; break;
          case 'swap': this.swapEdge = true; break;
        }
      });
      const up = (e) => {
        btn.classList.remove('active');
        if (act === 'fire') this.fire = false;
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    });
  }

  setTouchMode(on) {
    this.touchMode = on;
    document.body.classList.toggle('touch-on', on);
    if (this.touchRoot) {
      this.touchRoot.classList.toggle('hidden', !on);
      this.touchRoot.setAttribute('aria-hidden', on ? 'false' : 'true');
    }
    if (!on) {
      this.joyX = 0;
      this.joyY = 0;
      this._aimToggle = false;
      this.aim = false;
      this.fire = false;
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) {
      this.keys.clear();
      this.fire = false;
      this.fireEdge = false;
      this.aim = false;
      this._aimToggle = false;
      this.joyX = 0;
      this.joyY = 0;
      this.lookDX = 0;
      this.lookDY = 0;
      this.slotEdge = null;
      this.swapEdge = false;
      this.reloadEdge = false;
      this.jumpEdge = false;
      this.grenadeEdge = false;
      this.crouchEdge = false;
      this.pauseEdge = false;
    }
  }

  requestLock() {
    if (this.touchMode) return;
    try {
      const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch {}
  }

  exitLock() {
    try {
      if (document.pointerLockElement) document.exitPointerLock();
    } catch {}
  }

  clearEdges() {
    this.fireEdge = false;
    this.jumpEdge = false;
    this.reloadEdge = false;
    this.grenadeEdge = false;
    this.swapEdge = false;
    this.crouchEdge = false;
    this.slotEdge = null;
    this.pauseEdge = false;
  }
}
