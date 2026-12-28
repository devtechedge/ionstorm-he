import { clamp } from './flight';
import type { Vec3 } from './types';

export interface ScreenAnchor {
  x: number; // 0..1 normalized screen x
  y: number; // 0..1 normalized screen y
  offscreen: boolean;
  edgeAngleDeg: number; // 0 = right, 90 = down, -90 = up, 180 = left
}

export const EDGE_MARGIN_X = 0.07;
export const EDGE_MARGIN_Y = 0.12;
export const ONSCREEN_MIN_X = 0.03;
export const ONSCREEN_MAX_X = 0.97;
export const ONSCREEN_MIN_Y = 0.05;
export const ONSCREEN_MAX_Y = 0.95;

/**
 * Maps a projected contact to a HUD anchor. Contacts inside the frame keep their projected
 * coordinates; contacts outside the frame, or behind the camera, collapse to the nearest
 * frame-edge anchor together with an outward arrow angle.
 *
 * `camDir` is the contact direction in camera space (+x right, +y up, -z forward) and is
 * only read for behind-camera contacts.
 */
export function computeScreenAnchor(
  proj: { x: number; y: number; inFront: boolean },
  camDir: Vec3 | null
): ScreenAnchor {
  if (
    proj.inFront &&
    proj.x >= ONSCREEN_MIN_X &&
    proj.x <= ONSCREEN_MAX_X &&
    proj.y >= ONSCREEN_MIN_Y &&
    proj.y <= ONSCREEN_MAX_Y
  ) {
    return { x: proj.x, y: proj.y, offscreen: false, edgeAngleDeg: 0 };
  }

  let dx: number;
  let dy: number;
  if (proj.inFront) {
    dx = proj.x - 0.5;
    dy = proj.y - 0.5;
  } else if (camDir) {
    const len = Math.hypot(camDir.x, camDir.y);
    if (len < 1e-3) {
      // Directly abeam behind the camera: anchor to the bottom edge
      dx = 0;
      dy = 1;
    } else {
      dx = camDir.x / len;
      dy = -camDir.y / len;
    }
  } else {
    dx = 0;
    dy = 1;
  }

  const mag = Math.max(Math.abs(dx), Math.abs(dy), 1e-4);
  const ux = dx / mag;
  const uy = dy / mag;
  const scale = Math.min(
    (0.5 - EDGE_MARGIN_X) / Math.max(Math.abs(ux), 1e-4),
    (0.5 - EDGE_MARGIN_Y) / Math.max(Math.abs(uy), 1e-4)
  );
  return {
    x: clamp(0.5 + ux * scale, EDGE_MARGIN_X, 1 - EDGE_MARGIN_X),
    y: clamp(0.5 + uy * scale, EDGE_MARGIN_Y, 1 - EDGE_MARGIN_Y),
    offscreen: true,
    edgeAngleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}
