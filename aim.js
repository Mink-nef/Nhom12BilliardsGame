import { SETTINGS } from './settings.js';

const R = SETTINGS.BALL_RADIUS;

function rayCircleNearest(ox, oy, dx, dy, cx, cy, rad) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = fx * dx + fy * dy;
    const c = fx * fx + fy * fy - rad * rad;
    const disc = b * b - c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    const t = -b - root;
    if (t < 0.5) return null;
    return {
        t,
        x: ox + dx * t,
        y: oy + dy * t,
        nx: (ox + dx * t - cx) / rad,
        ny: (oy + dy * t - cy) / rad
    };
}

/**
 * Tim va cham dau tien cua tia tu bi cai va tra ve marker ghost-ball
 * cung huong lan du kien cua bi muc tieu.
 */
export function computeAimPreview(cueX, cueY, aimX, aimY, objectBalls, cueBallRadius = R) {
    if (!objectBalls || !Array.isArray(objectBalls) || objectBalls.length === 0) {
        const far = 900;
        const dx = Math.cos(Math.atan2(aimY - cueY, aimX - cueX));
        const dy = Math.sin(Math.atan2(aimY - cueY, aimX - cueX));
        return {
            aimEnd: { x: cueX + dx * far, y: cueY + dy * far },
            hit: null,
            contactPoint: null,
            reflectCue: null,
            reflectEnd: null,
            objectDir: null,
            objectEnd: null,
            objectCenter: null,
            ghostBall: null
        };
    }

    let dx = aimX - cueX;
    let dy = aimY - cueY;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    let best = null;
    for (const b of objectBalls) {
        if (!b || typeof b.active !== 'boolean' || typeof b.visible !== 'boolean') continue;
        if (!b.active || !b.visible) continue;
        if (typeof b.x !== 'number' || typeof b.y !== 'number') continue;
        const hit = rayCircleNearest(cueX, cueY, dx, dy, b.x, b.y, cueBallRadius + R);
        if (hit && (!best || hit.t < best.t)) {
            best = { ...hit, ball: b };
        }
    }

    if (!best) {
        const far = 900;
        return {
            aimEnd: { x: cueX + dx * far, y: cueY + dy * far },
            hit: null,
            contactPoint: null,
            reflectCue: null,
            reflectEnd: null,
            objectDir: null,
            objectEnd: null,
            objectCenter: null,
            ghostBall: null
        };
    }

    const { ball } = best;
    const contactNormal = {
        x: -best.nx,
        y: -best.ny
    };
    const objectDir = contactNormal;
    const ghostBall = {
        x: ball.x - contactNormal.x * (cueBallRadius * 2),
        y: ball.y - contactNormal.y * (cueBallRadius * 2)
    };
    const hit = {
        x: best.x,
        y: best.y
    };
    const contactPoint = {
        x: ball.x - contactNormal.x * R,
        y: ball.y - contactNormal.y * R
    };

    const normalProjection = dx * contactNormal.x + dy * contactNormal.y;
    const cueReflectVector = {
        x: dx - normalProjection * contactNormal.x,
        y: dy - normalProjection * contactNormal.y
    };
    const cueReflectLength = Math.hypot(cueReflectVector.x, cueReflectVector.y);
    const reflectCue = cueReflectLength > 0.0001
        ? {
            x: cueReflectVector.x / cueReflectLength,
            y: cueReflectVector.y / cueReflectLength
        }
        : null;

    const ext = 84;
    return {
        aimEnd: ghostBall,
        hit,
        contactPoint,
        reflectCue,
        reflectEnd: reflectCue
            ? {
                x: hit.x + reflectCue.x * ext,
                y: hit.y + reflectCue.y * ext
            }
            : null,
        objectDir,
        objectEnd: { x: ball.x + objectDir.x * ext, y: ball.y + objectDir.y * ext },
        objectCenter: { x: ball.x, y: ball.y },
        ghostBall
    };
}
