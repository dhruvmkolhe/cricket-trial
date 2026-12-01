import type { CricketMatchController } from '../game/matchController';
import { PITCH_CONSTANTS, clamp } from '../game/physics';
import { getStadiumById } from '../game/stadiums';

export class CricketRenderer2D {
  private container: HTMLElement;
  private controller: CricketMatchController;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private frameId = 0;
  private timeoutId = 0;
  private disposed = false;
  private pausedFrameDrawn = false;
  private lastTimeMs = performance.now();
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, controller: CricketMatchController) {
    this.container = container;
    this.controller = controller;
    this.canvas = document.createElement('canvas');
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.setAttribute('data-testid', 'cricket-2d-canvas');
    this.container.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D Canvas context unavailable');
    }
    this.ctx = ctx;

    this.resizeObserver = new ResizeObserver(() => {
      this.pausedFrameDrawn = false;
      this.resize();
    });
    this.resizeObserver.observe(this.container);
    this.resize();

    this.lastTimeMs = performance.now();
    this.tick();
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(Math.max((now - this.lastTimeMs) / 1000, 0.001), 0.05);
    this.lastTimeMs = now;

    if (this.controller.screen === 'paused') {
      if (!this.pausedFrameDrawn) {
        this.draw();
        this.pausedFrameDrawn = true;
      }
      this.timeoutId = window.setTimeout(() => {
        if (!this.disposed) this.frameId = requestAnimationFrame(this.tick);
      }, 100);
      return;
    }

    this.pausedFrameDrawn = false;
    this.controller.step(dt);
    this.draw();
    this.frameId = requestAnimationFrame(this.tick);
  };

  private draw(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const ctx = this.ctx;
    const ctrl = this.controller;
    const snap = ctrl.getSnapshot();
    const stadium = getStadiumById(ctrl.stadiumId);

    // Stadium outer background
    ctx.fillStyle = stadium.outerParkColor;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const fieldRadiusPx = Math.min(w, h) * 0.42;
    const scale = fieldRadiusPx / PITCH_CONSTANTS.boundaryRadius; // px per meter

    // World to screen: (+X = right, +Z = bottom/batter end, -Z = top/bowler end)
    const toScreen = (wx: number, wz: number) => ({
      x: cx + wx * scale,
      y: cy + wz * scale,
    });

    // Stadium seating ring
    ctx.beginPath();
    ctx.arc(cx, cy, fieldRadiusPx * 1.18, 0, Math.PI * 2);
    ctx.fillStyle = stadium.bowlColor;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = stadium.accentColor;
    ctx.stroke();

    // Mowed concentric turf rings
    for (let r = 6; r >= 1; r--) {
      ctx.beginPath();
      ctx.arc(cx, cy, fieldRadiusPx * (r / 6) * 1.06, 0, Math.PI * 2);
      ctx.fillStyle = r % 2 === 0 ? stadium.turfSecondary : stadium.turfPrimary;
      ctx.fill();
    }

    // Boundary rope
    ctx.beginPath();
    ctx.arc(cx, cy, fieldRadiusPx, 0, Math.PI * 2);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 30-yard circle
    ctx.beginPath();
    ctx.arc(cx, cy, 27.4 * scale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Rolled clay pitch rectangle (or blue rain covers during Rain Delay)
    const pW = PITCH_CONSTANTS.pitchHalfWidth * 2 * scale;
    const pH = 22.56 * scale;
    if (ctrl.phase === 'rain_delay' || ctrl.weather.condition === 'rain_delay') {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(cx - pW * 0.6, cy - pH * 0.5, pW * 1.2, pH);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - pW * 0.6, cy - pH * 0.5, pW * 1.2, pH);
    } else {
      ctx.fillStyle = stadium.pitchColorLight;
      ctx.fillRect(cx - pW * 0.5, cy - pH * 0.5, pW, pH);
      const pc = ctrl.pitchCondition.condition;
      if (pc === 'green_top') {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.18)';
        ctx.fillRect(cx - pW * 0.5, cy - pH * 0.5, pW, pH);
      } else if (pc === 'dusty') {
        ctx.fillStyle = 'rgba(217, 119, 6, 0.16)';
        ctx.fillRect(cx - pW * 0.5, cy - pH * 0.5, pW, pH);
      } else if (pc === 'cracked') {
        ctx.fillStyle = 'rgba(146, 64, 14, 0.24)';
        ctx.fillRect(cx - pW * 0.5, cy - pH * 0.5, pW, pH);
      }
    }
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.5;

    // Popping creases
    [-1, 1].forEach((sign) => {
      const py = cy + sign * PITCH_CONSTANTS.poppingCreaseZ * scale;
      ctx.beginPath();
      ctx.moveTo(cx - pW * 0.65, py);
      ctx.lineTo(cx + pW * 0.65, py);
      ctx.stroke();
    });

    // Stumps at both ends
    [-1, 1].forEach((sign) => {
      const sy = cy + sign * PITCH_CONSTANTS.batterStumpsZ * scale;
      ctx.fillStyle = ctrl.stumpsBrokenEnd === 'batter' && sign === 1 ? '#ef4444' : '#fef3c7';
      ctx.fillRect(cx - 5, sy - 2, 10, 4);
    });

    // Shot aiming line (when batting)
    if (ctrl.playerRole === 'batting' && ctrl.screen === 'playing') {
      const batterPt = toScreen(0, PITCH_CONSTANTS.batterHitZoneZ);
      const rad = (ctrl.selectedShotAngleDeg * Math.PI) / 180;
      const dx = Math.sin(rad) * 16 * scale;
      const dz = -Math.cos(rad) * 16 * scale;
      ctx.beginPath();
      ctx.moveTo(batterPt.x, batterPt.y);
      ctx.lineTo(batterPt.x + dx, batterPt.y + dz);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Bowling pitch marker
    if (
      ctrl.screen === 'playing' &&
      ((ctrl.playerRole === 'bowling' && (ctrl.phase === 'pre_delivery' || ctrl.phase === 'run_up')) ||
        (ctrl.playerRole === 'batting' && (ctrl.phase === 'ball_in_flight' || ctrl.phase === 'run_up')))
    ) {
      const aimPt = toScreen(ctrl.aimTargetX, ctrl.aimTargetZ);
      ctx.beginPath();
      ctx.arc(aimPt.x, aimPt.y, 7, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(aimPt.x, aimPt.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
    }

    // Draw Fielders & Bowler
    for (const f of ctrl.fielders) {
      let fx = f.pos.x;
      let fz = f.pos.z;
      if (f.role === 'bowler' && ctrl.phase === 'run_up') {
        fz = -18.0 + ctrl.bowlerRunUpProgress * 8.15;
        fx = 0.42;
      }
      const pt = toScreen(fx, fz);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, f.role === 'keeper' ? 6 : 5, 0, Math.PI * 2);
      ctx.fillStyle = snap.bowlingTeam.primaryColor;
      ctx.fill();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw Batter & Non-striker
    const batPt = toScreen(-0.3, PITCH_CONSTANTS.batterHitZoneZ);
    ctx.beginPath();
    ctx.arc(batPt.x, batPt.y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = snap.battingTeam.primaryColor;
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Bat swing arc
    if (ctrl.batterSwingTimer > 0) {
      ctx.beginPath();
      ctx.arc(batPt.x, batPt.y, 13, 0, Math.PI);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    const nsPt = toScreen(1.1, -PITCH_CONSTANTS.poppingCreaseZ);
    ctx.beginPath();
    ctx.arc(nsPt.x, nsPt.y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = snap.battingTeam.primaryColor;
    ctx.fill();

    // Draw Umpire behind bowler stumps with signal indicator
    const umpPt = toScreen(-0.45, -12.6);
    ctx.beginPath();
    ctx.arc(umpPt.x, umpPt.y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (ctrl.umpire.signal !== 'idle') {
      ctx.beginPath();
      ctx.arc(umpPt.x, umpPt.y, 10, 0, Math.PI * 2);
      ctx.strokeStyle =
        ctrl.umpire.signal === 'out'
          ? '#ef4444'
          : ctrl.umpire.signal === 'not_out'
            ? '#34d399'
            : '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Ball trajectory trail & Hawkeye DRS overlay
    const ball = ctrl.ball;
    if (ctrl.phase === 'drs_review' && ctrl.drs.active) {
      const rFrames = ctrl.drs.replayFrames;
      if (rFrames.length > 1) {
        ctx.beginPath();
        rFrames.forEach((f, idx) => {
          const tp = toScreen(f.pos.x, f.pos.z);
          if (idx === 0) ctx.moveTo(tp.x, tp.y);
          else ctx.lineTo(tp.x, tp.y);
        });
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      const hk = ctrl.drs.hawkeye;
      if (hk && ctrl.drs.replayProgress >= 0.3 && hk.projectedFrames.length > 1) {
        ctx.beginPath();
        hk.projectedFrames.forEach((p, idx) => {
          const tp = toScreen(p.x, p.z);
          if (idx === 0) ctx.moveTo(tp.x, tp.y);
          else ctx.lineTo(tp.x, tp.y);
        });
        ctx.strokeStyle =
          hk.wicketVerdict === 'hitting'
            ? '#ef4444'
            : hk.wicketVerdict === 'umpires_call'
              ? '#f59e0b'
              : '#10b981';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        const pitchPt = toScreen(hk.pitchPoint.x, hk.pitchPoint.z);
        ctx.beginPath();
        ctx.arc(pitchPt.x, pitchPt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();

        const impPt = toScreen(hk.impactPoint.x, hk.impactPoint.z);
        ctx.beginPath();
        ctx.arc(impPt.x, impPt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
      }
    } else {
      if (ctrl.phase === 'highlight_replay' && ctrl.highlightReplay.highlight) {
        const hl = ctrl.highlightReplay.highlight;
        if (hl.frames.length > 1) {
          ctx.beginPath();
          hl.frames.forEach((f, idx) => {
            const tp = toScreen(f.pos.x, f.pos.z);
            if (idx === 0) ctx.moveTo(tp.x, tp.y);
            else ctx.lineTo(tp.x, tp.y);
          });
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const pitchPt = toScreen(hl.pitchPoint.x, hl.pitchPoint.z);
        ctx.beginPath();
        ctx.arc(pitchPt.x, pitchPt.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
      }
      if (ball.trail.length > 1) {
        ctx.beginPath();
        ball.trail.forEach((p, idx) => {
          const tp = toScreen(p.x, p.z);
          if (idx === 0) ctx.moveTo(tp.x, tp.y);
          else ctx.lineTo(tp.x, tp.y);
        });
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }

    // Ball shadow & elevated ball disc
    const bShadow = toScreen(ball.pos.x, ball.pos.z);
    ctx.beginPath();
    ctx.arc(bShadow.x, bShadow.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();

    const heightLift = clamp(ball.pos.y * 4.5, 0, 36);
    const ballSize = 4 + clamp(ball.pos.y * 0.45, 0, 5);
    ctx.beginPath();
    ctx.arc(bShadow.x, bShadow.y - heightLift, ballSize, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Celebratory pulse rings in 2D view
    if (ctrl.activeCelebration) {
      const progress = 1 - ctrl.activeCelebration.remainingSec / Math.max(0.1, ctrl.activeCelebration.durationSec);
      const ringRadius = fieldRadiusPx * (0.25 + ((progress * 2.2) % 1) * 0.92);
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle =
        ctrl.activeCelebration.type === 'wicket' || ctrl.activeCelebration.type === 'hattrick'
          ? 'rgba(239, 68, 68, 0.55)'
          : 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Dynamic weather mist & falling rain streaks
    if (ctrl.weather.visibilityFactor < 0.98) {
      const mistAlpha = clamp((1 - ctrl.weather.visibilityFactor) * 0.36, 0, 0.28);
      ctx.fillStyle = `rgba(148, 163, 184, ${mistAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (ctrl.weather.rainIntensity > 0.05) {
      const dropCount = Math.round(65 * ctrl.weather.rainIntensity);
      const tPhase = (performance.now() * 0.001 * 420) % h;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < dropCount; i++) {
        const rx = ((i * 97 + tPhase * 0.25) % (w + 40)) - 20;
        const ry = (i * 61 + tPhase) % h;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4, ry + 14);
      }
      ctx.stroke();
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.timeoutId);
    this.resizeObserver.disconnect();
    this.canvas.remove();
  }
}
