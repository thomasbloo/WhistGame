import { Vector3 } from 'three';
import { TABLE } from '../scene/world/room';
import type { Game } from './game';

const CENTER = new Vector3(0, TABLE.height + 0.01, 0), EDGE = new Vector3(0.05, TABLE.height + 0.01, 0);
const TAP = 9;
const SENS = 0.0042;

/** Souris, tactile et clavier. Aucun verrouillage du pointeur n'est nécessaire. */
export function bindInput(g: Game): void {
  const c = g.canvas;
  const { stage, hud } = g;
  const pointers = new Map<number, { kind: 'look' | 'stick' | 'hand'; x: number; y: number; sx: number; sy: number; moved: number }>();
  const keys = new Set<string>();
  const stick = hud.joystick.firstElementChild as HTMLElement;

  const cardAt = (x: number, y: number, margin: number): number | null => {
    const me = stage.local;
    if (g.mode !== 'table' || !me || !me.hand.length || stage.rig.zoomTarget) return null;
    const ray = stage.rig.ray(x, y, c.clientWidth, c.clientHeight);
    const hit = stage.cards.pick(ray, me.hand, margin);
    return hit ? me.hand.indexOf(hit) : null;
  };
  const seatAt = (x: number, y: number): number | null => {
    let best: number | null = null, d = Math.max(56, c.clientHeight * 0.13);
    for (const a of stage.actors) {
      if (a.local) continue;
      const s = stage.toScreen(a.headPosition());
      const k = Math.hypot(s.x - x, s.y - y);
      if (s.visible && k < d) {
        d = k;
        best = a.seat;
      }
    }
    return best;
  };

  /** Retourne ou emblème d'atout, au centre du tapis. */
  const trumpAt = (x: number, y: number): boolean => {
    if (g.mode !== 'table' || stage.rig.zoomTarget) return false;
    const s = stage.toScreen(CENTER), e = stage.toScreen(EDGE);
    return s.visible && Math.hypot(s.x - x, s.y - y) < Math.max(26, Math.abs(e.x - s.x) + 6);
  };

  c.addEventListener('pointerdown', (e) => {
    g.touch = e.pointerType !== 'mouse';
    g.audio.unlock();
    hud.toggleWheel(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    c.setPointerCapture(e.pointerId);
    let kind: 'look' | 'stick' | 'hand' = 'look';
    if (g.mode === 'walk' && e.pointerType !== 'mouse' && e.clientX < c.clientWidth * 0.45 && ![...pointers.values()].some((p) => p.kind === 'stick')) {
      kind = 'stick';
      hud.joystick.style.left = `${e.clientX}px`;
      hud.joystick.style.top = `${e.clientY}px`;
      hud.joystick.classList.add('on');
    } else if (cardAt(e.clientX, e.clientY, 0.006) !== null) kind = 'hand';
    pointers.set(e.pointerId, { kind, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0 });
  });

  c.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse' && g.mode === 'table' && stage.local) {
        const i = cardAt(e.clientX, e.clientY, 0);
        stage.local.focus = i ?? stage.local.selected;
        c.style.cursor = i !== null || trumpAt(e.clientX, e.clientY) || seatAt(e.clientX, e.clientY) !== null ? 'pointer' : 'grab';
      } else c.style.cursor = g.mode === 'walk' || g.mode === 'setup' ? 'grab' : 'default';
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(p.x - p.sx, p.y - p.sy));
    if (p.kind === 'stick') {
      const R = 46;
      let ox = p.x - p.sx, oy = p.y - p.sy;
      const l = Math.hypot(ox, oy);
      if (l > R) {
        ox *= R / l;
        oy *= R / l;
      }
      stick.style.transform = `translate(${ox}px,${oy}px)`;
      stage.input.x = ox / R;
      stage.input.y = -oy / R;
    } else if (p.kind === 'hand') {
      if (p.moved > TAP) {
        const i = cardAt(p.x, p.y, 0.03);
        if (i !== null && stage.local) stage.local.focus = i;
      }
    } else if (g.mode === 'setup') stage.turnShowcase(dx * 0.01);
    else if (p.moved > TAP * 0.6) stage.rig.look(dx * SENS, dy * SENS);
  });

  const end = (e: PointerEvent, cancelled: boolean) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!p) return;
    if (p.kind === 'stick') {
      stage.input.x = stage.input.y = 0;
      hud.joystick.classList.remove('on');
      stick.style.transform = '';
      return;
    }
    if (cancelled || g.mode !== 'table') return;
    const tap = p.moved <= TAP;
    if (p.kind === 'hand') {
      const me = stage.local!;
      const i = tap ? cardAt(p.x, p.y, 0.006) : me.focus;
      const card = i === null ? null : me.hand[i]?.face ?? null;
      if (card === null) return;
      if (tap) g.tapCard(card);
      else g.select(card);
      return;
    }
    if (!tap) return;
    const seat = seatAt(p.x, p.y);
    if (stage.rig.zoomTarget) g.unzoom();
    else if (trumpAt(p.x, p.y)) hud.showTrump(true);
    else if (seat !== null) g.zoom(seat);
    else g.select(null);
  };
  c.addEventListener('pointerup', (e) => end(e, false));
  c.addEventListener('pointercancel', (e) => end(e, true));
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  // Au doigt, le navigateur n'autorise le son qu'au relâchement.
  for (const type of ['pointerdown', 'pointerup', 'click'] as const) window.addEventListener(type, () => g.audio.unlock(), { capture: true });
  window.addEventListener('resize', () => stage.resize());
  screen.orientation?.addEventListener?.('change', () => setTimeout(() => stage.resize(), 120));

  const walkKeys = () => {
    // Par position physique : ZQSD sur AZERTY et WASD sur QWERTY tombent au même endroit.
    const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
    stage.input.x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    stage.input.y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
  };
  window.addEventListener('keydown', (e) => {
    g.audio.unlock();
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (g.mode === 'walk') {
      keys.add(e.code);
      walkKeys();
      if (e.key.toLowerCase() === 'e' && !e.repeat) void g.sit();
      else if (e.key === 'Escape') g.pause();
      if (e.code.startsWith('Arrow')) e.preventDefault();
      return;
    }
    if (g.mode !== 'table') return;
    if (hud.trumpShown && e.key !== 'Enter' && e.key !== ' ') {
      hud.showTrump(false);
      return e.preventDefault();
    }
    const onButton = document.activeElement instanceof HTMLButtonElement;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (hud.moveChip(e.key === 'ArrowRight' ? 1 : -1)) return e.preventDefault();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (hud.moveChip(e.key === 'ArrowDown' ? 1 : -1, true)) return e.preventDefault();
    } else if (e.key === 'Enter' && (!onButton || document.activeElement!.classList.contains('chip')) && hud.confirmChip()) return e.preventDefault();
    switch (e.key.toLowerCase()) {
      case 'arrowleft': g.step(-1); break;
      case 'arrowright': g.step(1); break;
      case 'enter': if (onButton) return; g.confirm(); break;
      case 'f': g.stance('hand'); break;
      case 't': g.stance('table'); break;
      case 'c': g.recenter(); break;
      case 'g': hud.toggleWheel(); break;
      case 'j': g.notebook(); break;
      case 'a': hud.showTrump(); break;
      case 'escape': if (stage.rig.zoomTarget) g.unzoom(); else g.pause(); break;
      default: return;
    }
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (g.mode === 'walk') walkKeys();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    if (g.mode === 'walk') walkKeys();
  });
}
