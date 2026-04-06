import { TABLE as T, SETTINGS } from './settings.js';

const RAIL = {
    restitution: 0.92,
    friction: 0.06,
    frictionStatic: 0.22
};

export const POCKETS = [
    { x: 28, y: 28, r: 17, kind: 'corner' },
    { x: 400, y: 18, r: 12, kind: 'side' },
    { x: 772, y: 28, r: 17, kind: 'corner' },
    { x: 28, y: 372, r: 17, kind: 'corner' },
    { x: 400, y: 382, r: 12, kind: 'side' },
    { x: 772, y: 372, r: 17, kind: 'corner' }
];

/** Chỉ dùng fillStyle / stroke — tránh fillGradientStyle (một số GPU/driver WebGL lỗi → canvas đen). */
export function drawTableDecor(scene) {
    const g = scene.add.graphics();
    
    // ENHANCED: Table wood frame with better 3D effect
    // Outer dark shadow for depth
    g.fillStyle(0x24444b, 1);
    g.fillRoundedRect(4, 8, T.W - 8, T.H - 8, 16);
    
    // Main wood frame (warm brown)
    g.fillStyle(0xc4b17c, 1);
    g.fillRoundedRect(6, 6, T.W - 12, T.H - 12, 14);
    
    // Wood edge highlight (top-left light)
    g.lineStyle(3, 0xe7d7a3, 0.52);
    g.strokeRoundedRect(8, 8, T.W - 16, T.H - 16, 12);
    
    // Wood edge shadow (bottom-right)
    g.lineStyle(2, 0x736443, 0.56);
    g.strokeRoundedRect(10, 10, T.W - 20, T.H - 20, 10);

    // ENHANCED: Felt with better depth and lighting
    // Feltbase (dark green)
    g.fillStyle(0x2f8f42, 1);
    g.fillRoundedRect(20, 20, T.W - 40, T.H - 40, 10);
    
    // Felt subtle shading (bottom-right darker)
    g.fillStyle(0x1f6d34, 0.18);
    g.fillRoundedRect(24, 24, T.W - 48, T.H - 48, 8);
    
    // Felt top light reflection (top-left)
    g.fillStyle(0x68c07a, 0.16);
    g.fillRoundedRect(22, 22, (T.W - 44) * 0.68, 38, 8);
    
    // Gold border frame (elegant)
    g.lineStyle(3, 0xf6d75d, 0.78);
    g.strokeRoundedRect(20, 20, T.W - 40, T.H - 40, 10);
    
    // Inner felt border (subtle)
    g.lineStyle(1.5, 0x19592b, 0.34);
    g.strokeRoundedRect(22, 22, T.W - 44, T.H - 44, 9);

    // Professional grid (subtle, very faint)
    const inset = 38;
    const w = T.W - inset * 2;
    const h = T.H - inset * 2;
    const step = 52;
    g.lineStyle(0.8, 0xe5f6da, 0.065);
    for (let x = inset; x <= inset + w; x += step) {
        g.beginPath();
        g.moveTo(x, inset);
        g.lineTo(x, inset + h);
        g.strokePath();
    }
    for (let y = inset; y <= inset + h; y += step) {
        g.beginPath();
        g.moveTo(inset, y);
        g.lineTo(inset + w, y);
        g.strokePath();
    }

    // ENHANCED: Professional pockets with better 3D effect
    POCKETS.forEach((p) => {
        // Outer pocket rim with lighting
        g.fillStyle(0x0a0a0a, 1);
        g.fillCircle(p.x, p.y, p.r + 3);
        
        // Rim highlight (metallic top-left)
        g.lineStyle(2, 0xe4c973, 0.54);
        g.strokeCircle(p.x - 1, p.y - 1, p.r + 2);
        
        // Rim shadow
        g.lineStyle(2, 0x3b3320, 0.62);
        g.strokeCircle(p.x + 1, p.y + 1, p.r + 2);
        
        // Pocket hole (dark center)
        g.fillStyle(0x000000, 1);
        g.fillCircle(p.x, p.y, p.r);
        
        // Pocket lip highlight
        g.lineStyle(1.5, 0xc9a227, 0.6);
        g.strokeCircle(p.x, p.y, p.r);
        
        // Pocket depth (very dark with gradient effect)
        g.fillStyle(0x000000, 0.99);
        g.fillCircle(p.x, p.y, Math.max(5, p.r - 4));
    });

    // Centerline (kitchen line - elegant)
    scene.add.line(0, 0, T.kitchenRight, 42, T.kitchenRight, T.H - 42, 0xe7f6b2, 0.15).setOrigin(0);

    // Foot spot marker (subtle but visible)
    g.fillStyle(0xe7f6b2, 0.13);
    g.fillCircle(T.footSpot.x, T.footSpot.y, 5);
    g.lineStyle(1, 0xf7d96d, 0.34);
    g.strokeCircle(T.footSpot.x, T.footSpot.y, 5);
    g.lineStyle(1.5, 0xfff0a8, 0.22);
    g.strokeCircle(T.footSpot.x, T.footSpot.y, 4);

    return g;
}

function addStaticRail(scene, x, y, w, h, rot = 0) {
    const rect = scene.add.rectangle(x, y, w, h, 0x1a1a1a);
    rect.setAlpha(0);
    rect.setRotation(rot);
    scene.matter.add.gameObject(rect, {
        shape: { type: 'rectangle' },
        isStatic: true,
        ...RAIL,
        label: 'rail'
    });
    return rect;
}

export function buildRails(scene) {
    const t = 23;
    const bodies = [];
    bodies.push(addStaticRail(scene, 214, 10, 292, t));
    bodies.push(addStaticRail(scene, 586, 10, 292, t));
    bodies.push(addStaticRail(scene, 214, 390, 292, t));
    bodies.push(addStaticRail(scene, 586, 390, 292, t));
    bodies.push(addStaticRail(scene, 10, 200, t, 254));
    bodies.push(addStaticRail(scene, 790, 200, t, 254));

    const corners = [
        { x: 64, y: 50, w: 44, h: 18, rot: -0.56 },
        { x: 736, y: 50, w: 44, h: 18, rot: 0.56 },
        { x: 64, y: 350, w: 44, h: 18, rot: 0.56 },
        { x: 736, y: 350, w: 44, h: 18, rot: -0.56 }
    ];
    corners.forEach((c) => bodies.push(addStaticRail(scene, c.x, c.y, c.w, c.h, c.rot)));
    return bodies;
}

export function buildPocketSensors(scene) {
    const sensors = [];
    POCKETS.forEach((p) => {
        const sensorR =
            p.kind === 'corner'
                ? p.r + SETTINGS.BALL_RADIUS * 0.95
                : p.r + SETTINGS.BALL_RADIUS * 0.45;
        const circ = scene.add.circle(p.x, p.y, sensorR, 0x000000);
        circ.setAlpha(0);
        circ.setDepth(-100);  // Ensure it's below everything
        scene.matter.add.gameObject(circ, {
            shape: { type: 'circle', radius: sensorR },
            isStatic: true,
            isSensor: true,
            label: 'pocket',
            collisionFilter: { category: 0x0004, mask: 0x0001 }  // Only detect balls
        });
        sensors.push(circ);
    });
    return sensors;
}
