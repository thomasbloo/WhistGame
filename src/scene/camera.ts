import { MathUtils, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3 } from 'three';
import { COLLIDERS, ROOM } from './world/room';

const { clamp, damp, lerp, degToRad } = MathUtils;

export type SeatStance = 'neutral' | 'hand' | 'table';

/** Caméra unique : plan de menu, troisième personne, puis regard assis. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(50, 1, 0.03, 40);
  mode: 'menu' | 'walk' | 'seat' | 'showcase' | 'free' = 'menu';
  /** Personnage présenté pendant la préparation. */
  readonly showcase = new Vector3();
  /** Sa taille, cheveux compris. */
  showHeight = 1.78;
  stance: SeatStance = 'neutral';
  /** Regard libre du joueur, ajouté à la posture. */
  yaw = 0;
  pitch = 0;
  /** Cible du gros plan (adversaire consulté). */
  zoomTarget: Vector3 | null = null;
  blind = false;
  /** Jetons d'annonce présents sur le tapis. */
  bidding = false;
  /** Premier rang de jetons : distance au centre et hauteur. */
  readonly chips = { r: 0.5, y: 0.76 };
  motion = true;
  seatAngle = 0;
  /** Œil réel du personnage assis : hauteur, et distance au centre de la table. */
  eyeY = 1.27;
  eyeR = 1.06;
  /** 0 = troisième personne, 1 = vue assise. */
  seatBlend = 0;

  walkYaw = Math.PI;
  walkPitch = 0.18;
  readonly follow = new Vector3();
  /** Hauteur de tête du personnage suivi. */
  headY = 1.5;

  private time = 0;
  private aspect = 1;
  private readonly pos = new Vector3(0, 1.8, 3);
  private readonly quat = new Quaternion();
  private fov = 50;
  private snap = true;
  private sy = 0;
  private sp = 0;
  private readonly stanceNow = { pitch: -0.35, fwd: 0, up: 0, fov: 52 };
  readonly shake = { x: 0 };

  resize(w: number, h: number): void {
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }
  get portrait(): boolean {
    return this.aspect < 0.85;
  }

  private readonly fixed = new PerspectiveCamera();
  /**
   * Regard de repos pendant les annonces, sans aucun mouvement de tête. Ce qui est posé sur
   * la table se règle sur lui : rien ne bouge quand le joueur regarde ailleurs.
   */
  reference(): PerspectiveCamera {
    const c = this.fixed, b = this.seated('neutral'), r = this.eyeR - b.fwd;
    c.fov = b.fov;
    c.aspect = this.aspect;
    c.position.set(Math.sin(this.seatAngle) * r, this.eyeY + b.up, Math.cos(this.seatAngle) * r);
    c.rotation.set(b.pitch, this.seatAngle, 0, 'YXZ');
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    return c;
  }
  /** Cadre de chaque posture assise. */
  private seated(stance: SeatStance): { pitch: number; fwd: number; up: number; fov: number } {
    const port = this.portrait;
    return stance === 'hand' ? { pitch: -0.62, fwd: -0.01, up: 0.01, fov: port ? 62 : 44 }
      : stance === 'table' ? { pitch: port ? -0.34 : -0.33, fwd: -0.14, up: 0.05, fov: port ? 72 : 57 }
        : this.blind ? { pitch: port ? -0.20 : -0.17, fwd: -0.14, up: 0.02, fov: port ? 74 : 62 }
          : { pitch: port ? -0.40 : -0.345, fwd: -0.14, up: 0.04, fov: port ? 80 : 57 };
  }

  look(dx: number, dy: number): void {
    if (this.mode === 'walk') {
      this.walkYaw -= dx;
      this.walkPitch = clamp(this.walkPitch + dy, -0.22, 0.75);
    } else if (this.mode === 'seat') {
      const k = this.zoomTarget ? 0.5 : 1;
      this.yaw = clamp(this.yaw - dx * k, -1.75, 1.75);
      this.pitch = clamp(this.pitch - dy * k, this.lowest - this.stanceNow.pitch, 0.75);
    }
  }
  /** Inclinaison la plus basse : le bord inférieur de l'image s'arrête aux genoux. */
  private get lowest(): number {
    return Math.max(-1.05, degToRad(this.stanceNow.fov) / 2 - 1.15);
  }
  recenter(): void {
    this.yaw = this.pitch = 0;
    this.zoomTarget = null;
    this.stance = 'neutral';
    if (this.mode === 'walk') this.walkPitch = 0.18;
  }
  cut(): void {
    this.snap = true;
  }

  /** Position de l'œil assis, dans le monde. */
  eye(out = new Vector3()): Vector3 {
    const r = this.eyeR - this.stanceNow.fwd;
    return out.set(Math.sin(this.seatAngle) * r, this.eyeY + this.stanceNow.up, Math.cos(this.seatAngle) * r);
  }

  update(dt: number): void {
    this.time += dt;
    const wantPos = new Vector3(), wantQ = new Quaternion();
    let wantFov = 50;
    let k = 6;

    // Posture assise, amortie séparément pour rester douce pendant le regard libre.
    const s = this.stanceNow;
    const port = this.portrait;
    const base = this.seated(this.stance);
    if (this.bidding && !port && !this.blind && this.stance === 'neutral') {
      // Écran couché : le regard descend un peu pour garder la main visible sous les jetons.
      const down = Math.atan2(this.eyeY + s.up - this.chips.y, this.eyeR - s.fwd - this.chips.r);
      base.pitch = Math.min(base.pitch, Math.atan(0.5 * Math.tan(degToRad(base.fov) / 2)) - down);
    }
    for (const key of ['pitch', 'fwd', 'up', 'fov'] as const) s[key] = damp(s[key], base[key], 5.5, dt);
    this.sy = damp(this.sy, this.yaw, 14, dt);
    this.sp = damp(this.sp, this.pitch, 14, dt);

    const seatPos = this.eye();
    const seatQ = new Quaternion();
    {
      let yaw = this.seatAngle + this.sy, pitch = clamp(s.pitch + this.sp, Math.min(s.pitch, this.lowest), 0.55);
      if (this.zoomTarget) {
        const d = this.zoomTarget.clone().sub(seatPos);
        yaw = Math.atan2(-d.x, -d.z) ;
        pitch = Math.atan2(d.y + (this.blind ? 0.05 : -0.02), Math.hypot(d.x, d.z));
      }
      if (this.motion) {
        pitch += Math.sin(this.time * 0.9) * 0.0022;
        yaw += Math.sin(this.time * 0.53) * 0.0022;
        seatPos.y += Math.sin(this.time * 1.5) * 0.0012;
      }
      seatQ.setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
    }

    if (this.mode === 'menu') {
      const t = this.motion ? this.time * 0.045 : 0.4;
      const a = 0.35 + Math.sin(t) * 0.62;
      const r = port ? 4.6 : 4.2;
      wantPos.set(Math.sin(a) * r, 1.78 + 0.16 * Math.sin(t * 1.7), Math.cos(a) * r);
      const look = new Vector3(port ? 0 : -0.85 * Math.cos(a), port ? 1.25 : 1.28, port ? 0 : 0.85 * Math.sin(a));
      lookQuat(wantQ, wantPos, look);
      wantFov = port ? 62 : 47;
      k = 2.5;
    } else if (this.mode === 'showcase') {
      const c = this.showcase, tall = Math.max(1, this.showHeight / 1.78), dist = (port ? 2.15 : 2.3) * tall;
      wantFov = port ? 62 : 47;
      const half = Math.tan(degToRad(wantFov) / 2) * dist;
      // Le panneau occupe la droite (paysage) ou le bas (portrait) : on décale le cadre.
      const sx = port ? 0 : half * this.aspect * 0.46, mid = port ? 1.66 * tall - 0.80 * half : 0.92 * tall;
      wantPos.set(c.x + sx, mid + 0.10, c.z + dist);
      lookQuat(wantQ, wantPos, new Vector3(c.x + sx, mid, c.z));
      k = 4;
    } else {
      // Troisième personne
      const tp = new Vector3(), tq = new Quaternion();
      const head = this.follow.clone().add(new Vector3(0, this.headY, 0));
      const dir = new Vector3(Math.sin(this.walkYaw) * Math.cos(this.walkPitch), Math.sin(this.walkPitch), Math.cos(this.walkYaw) * Math.cos(this.walkPitch));
      const side = new Vector3(Math.cos(this.walkYaw), 0, -Math.sin(this.walkYaw)).multiplyScalar((port ? 0.12 : 0.46) * (1 - 0.8 * MathUtils.smoothstep(this.follow.z, 3.2, 4.6)));
      const dist = freeDistance(head, dir, port ? 2.9 : 2.6);
      tp.copy(head).addScaledVector(dir, dist).addScaledVector(side, Math.min(1, dist));
      tp.x = clamp(tp.x, -ROOM.x + 0.25, ROOM.x - 0.25);
      // Portes ouvertes : la caméra peut rester en retrait, sur le seuil.
      tp.z = clamp(tp.z, -ROOM.z + 0.25, inDoorway(tp.x) ? ROOM.z + 2.4 : ROOM.z - 0.25);
      tp.y = clamp(tp.y, 0.35, ROOM.h - 0.35);
      lookQuat(tq, tp, head.clone().addScaledVector(side, 0.8).add(new Vector3(0, -0.12, 0)));
      const b = MathUtils.smootherstep(this.seatBlend, 0, 1);
      wantPos.lerpVectors(tp, seatPos, b);
      wantPos.y += Math.sin(b * Math.PI) * 0.28;
      wantQ.slerpQuaternions(tq, seatQ, b);
      wantFov = lerp(port ? 62 : 50, this.zoomTarget ? 21 : s.fov, b);
      k = this.mode === 'seat' ? 11 : 12;
      if (this.zoomTarget) k = 5;
    }
    if (this.mode === 'free') return;
    const a = this.snap ? 1 : 1 - Math.exp(-k * dt);
    this.snap = false;
    this.pos.lerp(wantPos, a);
    this.quat.slerp(wantQ, a);
    this.fov += (wantFov - this.fov) * (this.zoomTarget ? 1 - Math.exp(-6 * dt) : a);
    this.camera.position.copy(this.pos);
    this.camera.quaternion.copy(this.quat);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  ray(x: number, y: number, w: number, h: number): Raycaster {
    const r = new Raycaster();
    r.setFromCamera(new Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
    return r;
  }
  get degFov(): number {
    return degToRad(this.fov);
  }
}

function lookQuat(q: Quaternion, from: Vector3, to: Vector3): void {
  const d = to.clone().sub(from);
  q.setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-d.x, -d.z))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.atan2(d.y, Math.hypot(d.x, d.z))));
}

const inDoorway = (x: number): boolean => Math.abs(x) < 0.95;

/** Rapproche la caméra si un mur ou un meuble haut la gêne. */
function freeDistance(o: Vector3, d: Vector3, max: number): number {
  let best = max;
  for (let t = 0.3; t <= max; t += 0.1) {
    const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t;
    const wall = Math.abs(x) > ROOM.x - 0.22 || (Math.abs(z) > ROOM.z - 0.22 && !(z > 0 && inDoorway(x))) || y < 0.3 || y > ROOM.h - 0.3;
    const furniture = y < 1.05 && COLLIDERS.some((c) => (c.kind === 'circle'
      ? Math.hypot(x - c.x, z - c.z) < c.r + 0.1
      : Math.abs(x - c.x) < c.hx + 0.1 && Math.abs(z - c.z) < c.hz + 0.1));
    if (wall || furniture) {
      best = t - 0.12;
      break;
    }
  }
  return Math.max(0.55, best);
}
