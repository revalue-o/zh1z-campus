// Authoritative 30Hz football physics engine (Node.js port).
// Coordinates match the WebGL pitch; binary snapshot is 48 bytes (<HHH + 3 * <BB6h).
export const CX = 46.0;
export const CZ = 200.0;
export const WIDTH = 34.0;
export const LENGTH = 52.5;
export const R = 0.24;
export const FLOOR = 0.29;
export const BASE = FLOOR + R;
export const POST = 3.66;
export const BAR = 2.70;
export const STEP = 1 / 30;

const clampInt16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));

export class Ball {
  constructor(homeX, homeZ) {
    this.home = [homeX, homeZ];
    this.epoch = 0;
    this.reset();
    // Match initial epoch=1 after first reset in Python dataclass init + reset()
  }

  reset() {
    this.x = this.home[0];
    this.z = this.home[1];
    this.y = BASE;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.wait = 0;
    this.still = 0;
    this.free = 0;
    this.last = '';
    this.dribbling = false;
    this.epoch = ((this.epoch ?? 0) + 1) & 0xff;
  }

  writeTo(view, offset) {
    view.setUint8(offset, this.epoch & 0xff);
    view.setUint8(offset + 1, this.wait > 0 ? 1 : 0);
    view.setInt16(offset + 2, clampInt16((this.x - CX) * 100), true);
    view.setInt16(offset + 4, clampInt16(this.y * 100), true);
    view.setInt16(offset + 6, clampInt16((this.z - CZ) * 100), true);
    view.setInt16(offset + 8, clampInt16(this.vx * 100), true);
    view.setInt16(offset + 10, clampInt16(this.vy * 100), true);
    view.setInt16(offset + 12, clampInt16(this.vz * 100), true);
  }

  stop(seconds) {
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.wait = seconds;
  }

  reflect(a, b, axis, radius) {
    const d = Math.hypot(a, b);
    if (d >= radius || d < 1e-8) return;
    const nx = a / d;
    const nz = b / d;
    const v = this[axis];
    const impulse = 1.72 * Math.min(0, v * nx + this.vz * nz);
    this[axis] = v - impulse * nx;
    this.vz -= impulse * nz;
    this.z += (radius - d) * nz;
    if (axis === 'vx') {
      this.x += (radius - d) * nx;
    } else {
      this.y += (radius - d) * nx;
    }
  }

  advance(dt) {
    this.vy -= 15 * dt;
    this.y += this.vy * dt;
    const ground = this.y <= BASE;
    if (ground) {
      this.y = BASE;
      this.vy = this.vy < -1.1 ? -this.vy * 0.53 : 0;
    }
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0) {
      const friction = ground ? (this.dribbling ? 9.0 : 3.8) : 0;
      const factor = Math.max(0, 1 - dt * (0.13 + friction / speed));
      this.vx *= factor;
      this.vz *= factor;
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    const end = Math.abs(this.z - CZ) - LENGTH;
    if (end > -0.5) {
      const signZ = this.z - CZ >= 0 ? 1 : -1;
      const dz = this.z - (CZ + signZ * LENGTH);
      if (this.y < BAR + 0.12) {
        this.reflect(this.x - (CX - POST), dz, 'vx', R + 0.085);
        this.reflect(this.x - (CX + POST), dz, 'vx', R + 0.085);
      }
      if (Math.abs(this.x - CX) < POST + 0.1) {
        this.reflect(this.y - BAR, dz, 'vy', R + 0.10);
      }
    }

    if (Math.abs(this.z - CZ) > LENGTH + R) {
      if (Math.abs(this.x - CX) < POST - R && this.y < BAR - R) {
        this.stop(2.4);
        return this.z > CZ ? 1 : 0;
      }
      this.stop(1.35);
    } else if (Math.abs(this.x - CX) > WIDTH + R) {
      this.stop(1.35);
    }
    return null;
  }
}

export class Pitch {
  constructor(clock = () => Date.now() / 1000) {
    this.clock = clock;
    this.reset();
  }

  reset() {
    this.balls = [
      new Ball(CX, CZ),
      new Ball(18.0, 235.0),
      new Ball(74.0, 165.0)
    ];
    this.scores = [0, 0];
    this.scoreHour = Math.floor(this.clock() / 3600);
    this.events = [];
    this.previous = null;
    this.watchers = new Set();
    this._bufA = Buffer.allocUnsafe(48);
    this._bufB = Buffer.allocUnsafe(48);
    this._flip = false;
  }

  isActive() {
    if (this.watchers.size > 0) return true;
    if (Math.floor(this.clock() / 3600) > this.scoreHour) return true;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (
        b.wait > 0 ||
        b.vx !== 0 ||
        b.vy !== 0 ||
        b.vz !== 0 ||
        b.y !== BASE ||
        b.x !== b.home[0] ||
        b.z !== b.home[1]
      ) {
        return true;
      }
    }
    return false;
  }

  static nearby(p) {
    if (!p.pose || p.pose.length < 3) return false;
    const x = p.pose[0] / 50 - CX;
    const y = p.pose[1] / 50;
    const z = p.pose[2] / 50 - CZ;
    return x * x + z * z < 10000 && y >= -2 && y <= 25;
  }

  nearby(p) {
    return Pitch.nearby(p);
  }

  kick(p, args, now) {
    if (!Array.isArray(args) || args.length !== 4 || !args.every(Number.isInteger)) {
      return false;
    }
    const [index, yaw, power, loft] = args;
    if (
      index < 0 || index >= 3 ||
      Math.abs(yaw) > 3142 ||
      power < 0 || power > 100 ||
      loft < 0 || loft > 100
    ) {
      return false;
    }
    if (!p.pose || p.pose.length < 5 || now - p.kicked < 0.35 || (p.pose[4] & 10) !== 0) {
      return false;
    }
    const b = this.balls[index];
    const x = p.pose[0] / 50;
    const y = p.pose[1] / 50;
    const z = p.pose[2] / 50;
    if (
      b.wait > 0 ||
      b.free > 0.14 ||
      b.y < y - 0.25 ||
      b.y > y + 1.55 ||
      Math.hypot(x - b.x, z - b.z) > 2.15
    ) {
      return false;
    }
    p.kicked = now;
    const speed = 8 + 0.20 * power;
    b.vx = -Math.sin(yaw / 1000) * speed;
    b.vz = -Math.cos(yaw / 1000) * speed;
    b.vy = 0.55 + power * 0.012 + loft * (0.045 + 0.00065 * power);
    b.last = p.name;
    b.free = 0.25;
    b.still = 0;
    b.dribbling = false;
    return true;
  }

  push(p, oldPose, dt) {
    if (
      !oldPose || oldPose.length < 3 ||
      !p.pose || p.pose.length < 5 ||
      (p.pose[4] & 3) !== 0 ||
      dt < 0.015 || dt > 0.55
    ) {
      return;
    }
    const x = p.pose[0] / 50;
    const y = p.pose[1] / 50;
    const z = p.pose[2] / 50;
    if (x < 11 || x > 81 || z < 146 || z > 254) return;

    const dx = x - oldPose[0] / 50;
    const dz = z - oldPose[2] / 50;
    const length = Math.hypot(dx, dz);
    if (length < 0.02 || length > Math.min(4, 23 * dt + 0.35)) return;

    const nx = dx / length;
    const nz = dz / length;
    for (const b of this.balls) {
      if (b.wait > 0 || b.free > 0 || Math.abs(b.y - y - 0.25) > 0.55) continue;
      const rx = b.x - x;
      const rz = b.z - z;
      const ahead = rx * nx + rz * nz;
      if (ahead <= -length - 0.1 || ahead >= 0.76 || Math.abs(rx * nz - rz * nx) > 0.52) continue;

      const speed = Math.min(19.5, length / dt + 0.78);
      if (b.vx * nx + b.vz * nz >= speed) continue;

      b.vx = nx * speed;
      b.vz = nz * speed;
      if (ahead < 0.42) {
        b.x += nx * (0.45 - ahead);
        b.z += nz * (0.45 - ahead);
      }
      b.free = 0.06;
      b.last = p.name;
      b.still = 0;
      b.dribbling = true;
    }
  }

  block(b, bodies) {
    const speed = Math.hypot(b.vx, b.vz);
    if (b.free > 0 || speed < 1 || b.y > 3.6) return;
    const ux = b.vx / speed;
    const uz = b.vz / speed;
    let first = speed * STEP;
    let normal = null;

    for (const p of bodies) {
      if (!p.pose || p.pose.length < 3) continue;
      const px = p.pose[0] / 50;
      const py = p.pose[1] / 50;
      const pz = p.pose[2] / 50;
      const dx = px - b.x;
      const dz = pz - b.z;
      if (Math.abs(dx) > 1.7 || Math.abs(dz) > 1.7 || b.y <= py - 0.15 || b.y >= py + 1.5) {
        continue;
      }
      const along = dx * ux + dz * uz;
      const across = dx * uz - dz * ux;
      if (along <= 0 || Math.abs(across) >= 0.50) continue;
      const hit = along - Math.sqrt(0.25 - across * across);
      if (hit < first) {
        first = hit;
        normal = [(dx - ux * hit) * 2, (dz - uz * hit) * 2];
      }
    }

    if (normal) {
      const [nx, nz] = normal;
      const bounce = 1.6 * (nx * b.vx + nz * b.vz);
      b.vx -= nx * bounce;
      b.vz -= nz * bounce;
      b.free = 0.12;
    }
  }

  step(bodies = []) {
    const hour = Math.floor(this.clock() / 3600);
    if (hour > this.scoreHour) {
      console.log(`football hourly reset north=${this.scores[0]} south=${this.scores[1]}`);
      this.scoreHour = hour;
      this.scores[0] = 0;
      this.scores[1] = 0;
      this.previous = null;
    }

    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (b.wait > 0) {
        b.wait -= STEP;
        if (b.wait <= 0) b.reset();
        continue;
      }
      b.free = Math.max(0, b.free - STEP);
      if (b.vx === 0 && b.vy === 0 && b.vz === 0 && b.y === BASE) {
        if (b.x !== b.home[0] || b.z !== b.home[1]) {
          b.still += STEP;
          if (b.still > 35) b.reset();
        }
        continue;
      }
      b.still = 0;
      this.block(b, bodies);
      for (let sub = 0; sub < 4; sub++) {
        const goal = b.advance(STEP / 4);
        if (b.wait > 0) {
          if (goal !== null && i === 0) {
            this.scores[goal] = (this.scores[goal] + 1) & 0xffff;
          }
          this.events.push([i, goal, b.last]);
          break;
        }
      }
    }
  }

  snapshot() {
    const buf = this._flip ? this._bufA : this._bufB;
    this._flip = !this._flip;
    const view = new DataView(buf.buffer, buf.byteOffset, 48);
    view.setUint16(0, 0, true);
    view.setUint16(2, this.scores[0] & 0xffff, true);
    view.setUint16(4, this.scores[1] & 0xffff, true);
    for (let i = 0; i < 3; i++) {
      this.balls[i].writeTo(view, 6 + i * 14);
    }
    return buf;
  }

  publish(playersMap, emit, encode) {
    const audience = new Set();
    for (const [key, p] of playersMap.entries()) {
      if (p.football && Pitch.nearby(p)) audience.add(key);
    }
    for (const key of this.watchers) {
      if (!audience.has(key) && playersMap.has(key)) {
        emit(encode('fieldExit'), [key]);
      }
    }
    if (audience.size > 0) {
      const packet = this.snapshot();
      const changed = !this.previous || !packet.equals(this.previous);
      let targets;
      if (changed) {
        targets = [...audience];
      } else {
        targets = [];
        for (const key of audience) {
          if (!this.watchers.has(key)) targets.push(key);
        }
      }
      if (targets.length > 0) {
        emit(packet, targets);
      }
      for (const ev of this.events) {
        emit(encode('ballEvent', ...ev), [...audience]);
      }
      this.previous = packet;
    }
    this.events.length = 0;
    this.watchers = audience;
  }
}
