import * as THREE from 'three';
import { getStadiumById } from '../game/stadiums';
import type { StadiumConfig } from '../game/types';

export interface StadiumTextures {
  outfieldMap: THREE.CanvasTexture;
  pitchMap: THREE.CanvasTexture;
  pitchBumpMap: THREE.CanvasTexture;
  ballMap: THREE.CanvasTexture;
  ballBumpMap: THREE.CanvasTexture;
  boundaryBannerMap: THREE.CanvasTexture;
  scoreboardMap: THREE.CanvasTexture;
  shadowDiscMap: THREE.CanvasTexture;
}

export function createStadiumTextures(
  maxAnisotropy: number,
  stadium: StadiumConfig = getStadiumById('championship'),
): StadiumTextures {
  // 1. Outfield mowed concentric + radial turf texture
  const turfCanvas = document.createElement('canvas');
  turfCanvas.width = 1024;
  turfCanvas.height = 1024;
  const tCtx = turfCanvas.getContext('2d')!;
  const cx = 512;
  const cy = 512;

  tCtx.fillStyle = stadium.turfSecondary;
  tCtx.fillRect(0, 0, 1024, 1024);

  // Concentric mowed rings
  for (let r = 500; r > 20; r -= 32) {
    const isLight = Math.floor(r / 32) % 2 === 0;
    tCtx.beginPath();
    tCtx.arc(cx, cy, r, 0, Math.PI * 2);
    tCtx.fillStyle = isLight ? stadium.turfPrimary : stadium.turfSecondary;
    tCtx.fill();
  }

  // Subtle mowed grass grain
  tCtx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let i = 0; i < 4000; i++) {
    const x = (i * 197) % 1024;
    const y = (i * 353) % 1024;
    tCtx.fillRect(x, y, 2, 5);
  }

  // Crisp 30-yard inner fielding circle (two semi-circles + straight connectors)
  tCtx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
  tCtx.lineWidth = 4;
  tCtx.beginPath();
  tCtx.arc(cx, cy, 200, 0, Math.PI * 2);
  tCtx.stroke();

  const outfieldMap = new THREE.CanvasTexture(turfCanvas);
  outfieldMap.colorSpace = THREE.SRGBColorSpace;
  outfieldMap.anisotropy = maxAnisotropy;

  // 2. Rolled clay cricket pitch + crisp white creases
  const pitchCanvas = document.createElement('canvas');
  pitchCanvas.width = 512;
  pitchCanvas.height = 1024;
  const pCtx = pitchCanvas.getContext('2d')!;

  const pitchGrad = pCtx.createLinearGradient(0, 0, 512, 0);
  pitchGrad.addColorStop(0, stadium.pitchColorDark);
  pitchGrad.addColorStop(0.25, stadium.pitchColorLight);
  pitchGrad.addColorStop(0.5, stadium.pitchColorLight);
  pitchGrad.addColorStop(0.75, stadium.pitchColorLight);
  pitchGrad.addColorStop(1, stadium.pitchColorDark);
  pCtx.fillStyle = pitchGrad;
  pCtx.fillRect(0, 0, 512, 1024);

  // Wear patches around good length & bowler follow-through
  const drawWear = (wx: number, wy: number, rx: number, ry: number, alpha: number) => {
    const g = pCtx.createRadialGradient(wx, wy, 4, wx, wy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(92, 72, 46, ${alpha})`);
    g.addColorStop(1, 'rgba(92, 72, 46, 0)');
    pCtx.fillStyle = g;
    pCtx.beginPath();
    pCtx.ellipse(wx, wy, rx, ry, 0, 0, Math.PI * 2);
    pCtx.fill();
  };
  drawWear(280, 260, 48, 90, 0.32);
  drawWear(230, 740, 44, 85, 0.35);
  drawWear(256, 120, 60, 45, 0.28);
  drawWear(256, 904, 60, 45, 0.28);

  // Soil speckles
  for (let i = 0; i < 2500; i++) {
    const sx = (i * 97) % 512;
    const sy = (i * 233) % 1024;
    pCtx.fillStyle = i % 2 === 0 ? 'rgba(70, 55, 35, 0.14)' : 'rgba(245, 232, 204, 0.12)';
    pCtx.fillRect(sx, sy, 2, 2);
  }

  // Crisp white crease lines (pitch plane is 3.2m x 22.56m)
  // Stumps at z = ±10.06m -> normalized Y = (10.06 + 11.28) / 22.56
  // Popping crease at z = ±8.84m
  pCtx.strokeStyle = '#f8fafc';
  pCtx.lineWidth = 6;
  const toPy = (z: number) => ((z + 11.28) / 22.56) * 1024;
  const toPx = (x: number) => ((x + 1.6) / 3.2) * 512;

  const drawLine = (x1: number, z1: number, x2: number, z2: number) => {
    pCtx.beginPath();
    pCtx.moveTo(toPx(x1), toPy(z1));
    pCtx.lineTo(toPx(x2), toPy(z2));
    pCtx.stroke();
  };

  // Bowling & popping & return creases at both ends
  [-1, 1].forEach((sign) => {
    drawLine(-1.32, sign * 10.06, 1.32, sign * 10.06); // Bowling crease
    drawLine(-1.55, sign * 8.84, 1.55, sign * 8.84); // Popping crease
    drawLine(-1.32, sign * 8.84, -1.32, sign * 11.1); // Return crease L
    drawLine(1.32, sign * 8.84, 1.32, sign * 11.1); // Return crease R
  });

  const pitchMap = new THREE.CanvasTexture(pitchCanvas);
  pitchMap.colorSpace = THREE.SRGBColorSpace;
  pitchMap.anisotropy = maxAnisotropy;

  // Pitch bump map
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 3200; i++) {
    const x = (i * 61) % 256;
    const y = (i * 139) % 512;
    bCtx.fillStyle = i % 2 === 0 ? '#969696' : '#686868';
    bCtx.fillRect(x, y, 2, 3);
  }
  const pitchBumpMap = new THREE.CanvasTexture(bumpCanvas);

  // 3. Leather cricket ball texture with stitched seam
  const ballCanvas = document.createElement('canvas');
  ballCanvas.width = 512;
  ballCanvas.height = 256;
  const blCtx = ballCanvas.getContext('2d')!;
  const ballGrad = blCtx.createLinearGradient(0, 0, 0, 256);
  ballGrad.addColorStop(0, '#991b1b');
  ballGrad.addColorStop(0.5, '#b91c1c');
  ballGrad.addColorStop(1, '#7f1d1d');
  blCtx.fillStyle = ballGrad;
  blCtx.fillRect(0, 0, 512, 256);

  // Equatorial seam band
  blCtx.fillStyle = '#7f1d1d';
  blCtx.fillRect(0, 114, 512, 28);
  blCtx.strokeStyle = '#fef3c7';
  blCtx.lineWidth = 3;
  blCtx.setLineDash([8, 6]);
  [121, 128, 135].forEach((y) => {
    blCtx.beginPath();
    blCtx.moveTo(0, y);
    blCtx.lineTo(512, y);
    blCtx.stroke();
  });

  const ballMap = new THREE.CanvasTexture(ballCanvas);
  ballMap.colorSpace = THREE.SRGBColorSpace;
  ballMap.anisotropy = maxAnisotropy;

  const ballBumpCanvas = document.createElement('canvas');
  ballBumpCanvas.width = 256;
  ballBumpCanvas.height = 128;
  const bbCtx = ballBumpCanvas.getContext('2d')!;
  bbCtx.fillStyle = '#808080';
  bbCtx.fillRect(0, 0, 256, 128);
  bbCtx.fillStyle = '#d8d8d8';
  for (let x = 0; x < 256; x += 8) {
    bbCtx.fillRect(x, 58, 4, 3);
    bbCtx.fillRect(x, 66, 4, 3);
  }
  const ballBumpMap = new THREE.CanvasTexture(ballBumpCanvas);

  // 4. Perimeter advertising boards
  const advCanvas = document.createElement('canvas');
  advCanvas.width = 1024;
  advCanvas.height = 128;
  const aCtx = advCanvas.getContext('2d')!;
  const colors = ['#0f172a', stadium.bowlColor, stadium.turfSecondary, '#7c2d12'];
  const labels = [stadium.scoreboardTitle, 'CHAMPIONSHIP SERIES', 'PRECISION SPORTS', 'WICKET & WILLOW'];
  for (let i = 0; i < 4; i++) {
    aCtx.fillStyle = colors[i];
    aCtx.fillRect(i * 256, 0, 256, 128);
    aCtx.fillStyle = '#f8fafc';
    aCtx.font = 'bold 24px sans-serif';
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'middle';
    aCtx.fillText(labels[i], i * 256 + 128, 64);
    aCtx.fillStyle = stadium.accentColor;
    aCtx.fillRect(i * 256, 0, 256, 7);
  }
  const boundaryBannerMap = new THREE.CanvasTexture(advCanvas);
  boundaryBannerMap.colorSpace = THREE.SRGBColorSpace;
  boundaryBannerMap.wrapS = THREE.RepeatWrapping;
  boundaryBannerMap.repeat.set(-12, 1);
  boundaryBannerMap.anisotropy = maxAnisotropy;

  // 5. Stadium scoreboard monument texture
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 512;
  sbCanvas.height = 256;
  const sCtx = sbCanvas.getContext('2d')!;
  sCtx.fillStyle = '#090f1a';
  sCtx.fillRect(0, 0, 512, 256);
  sCtx.strokeStyle = stadium.accentColor;
  sCtx.lineWidth = 8;
  sCtx.strokeRect(8, 8, 496, 240);
  sCtx.fillStyle = stadium.accentColor;
  sCtx.font = 'bold 32px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.fillText(stadium.scoreboardTitle, 256, 74);
  sCtx.fillStyle = '#f8fafc';
  sCtx.font = 'bold 52px monospace';
  sCtx.fillText('LIVE MATCH', 256, 152);
  sCtx.fillStyle = '#38bdf8';
  sCtx.font = '22px sans-serif';
  sCtx.fillText(stadium.scoreboardSubtitle, 256, 206);
  const scoreboardMap = new THREE.CanvasTexture(sbCanvas);
  scoreboardMap.colorSpace = THREE.SRGBColorSpace;

  // 6. Soft radial contact shadow disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  shGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowDiscMap = new THREE.CanvasTexture(shCanvas);

  return {
    outfieldMap,
    pitchMap,
    pitchBumpMap,
    ballMap,
    ballBumpMap,
    boundaryBannerMap,
    scoreboardMap,
    shadowDiscMap,
  };
}
