import { SETTINGS } from './settings.js';

export const CUE_STYLES = [
    {
        id: 'classic',
        name: 'Gậy cổ điển',
        shaft: 0x3d2b1f,
        shaftHi: 0x5c4030,
        forearm: 0x4a3426,
        foreHi: 0x6b4a38,
        wrap: 0x2a1810,
        ring: 0xd4a84b,
        ringHi: 0xf5e6a8,
        ferrule: 0xc8dde8,
        tip: 0xf8f6f3,
        tipEdge: 0x9ca3af,
        length: 172,
        width: 6
    },
    {
        id: 'carbon',
        name: 'Carbon xám',
        shaft: 0x0f172a,
        shaftHi: 0x1e293b,
        forearm: 0x1e293b,
        foreHi: 0x334155,
        wrap: 0x020617,
        ring: 0x38bdf8,
        ringHi: 0x7dd3fc,
        ferrule: 0xe2e8f0,
        tip: 0xffffff,
        tipEdge: 0x64748b,
        length: 176,
        width: 5
    },
    {
        id: 'ruby',
        name: 'Ruby đỏ',
        shaft: 0x3f0d12,
        shaftHi: 0x7f1d1d,
        forearm: 0x5c1518,
        foreHi: 0x991b1b,
        wrap: 0x2a0a0c,
        ring: 0xfca5a5,
        ringHi: 0xfecaca,
        ferrule: 0xfce7f3,
        tip: 0xfff1f2,
        tipEdge: 0x9f1239,
        length: 168,
        width: 6
    },
    {
        id: 'emerald',
        name: 'Emerald',
        shaft: 0x022c22,
        shaftHi: 0x065f46,
        forearm: 0x064e3b,
        foreHi: 0x059669,
        wrap: 0x011f1a,
        ring: 0x6ee7b7,
        ringHi: 0xd1fae5,
        ferrule: 0xccfbf1,
        tip: 0xecfdf5,
        tipEdge: 0x0d9488,
        length: 174,
        width: 6
    },
    {
        id: 'gold',
        name: 'Vàng đua',
        shaft: 0x3f2d0f,
        shaftHi: 0x713f12,
        forearm: 0x5c3d10,
        foreHi: 0x854d0e,
        wrap: 0x29200a,
        ring: 0xfde047,
        ringHi: 0xfef9c3,
        ferrule: 0xfef3c7,
        tip: 0xfffff0,
        tipEdge: 0xb45309,
        length: 178,
        width: 7
    }
];

function addRoundRect(scene, x, y, w, h, fill, alpha = 1, rad = 3) {
    const g = scene.add.graphics();
    g.fillStyle(fill, alpha);
    g.fillRoundedRect(x - w / 2, y - h / 2, w, h, rad);
    return g;
}

export class PoolCue {
    constructor(scene, styleIndex = 0) {
        this.scene = scene;
        this.styleIndex = styleIndex;
        this.container = scene.add.container(0, 0);
        this.container.setDepth(4);
        this.container.setVisible(false);
        this.applyStyle(styleIndex);
    }

    applyStyle(styleIndex) {
        const st = CUE_STYLES[styleIndex % CUE_STYLES.length];
        this.styleIndex = styleIndex % CUE_STYLES.length;
        this.container.removeAll(true);

        const L = st.length + 16;
        const w = Math.max(4.6, st.width - 0.4);
        const half = L / 2;
        const layers = [];

        const drop = this.scene.add.graphics();
        drop.fillStyle(0x000000, 0.14);
        drop.fillRoundedRect(-half + 3, -w / 2 - 0.2, L - 6, w + 2, 4);
        drop.setPosition(2.8, 2.4);
        layers.push(drop);

        const buttR = w * 0.92;
        const butt = this.scene.add.circle(-half + 6, 0, buttR, 0x0b1216, 1);
        butt.setStrokeStyle(1, st.ring, 0.32);
        layers.push(butt);

        const shaftLen = L * 0.55;
        const shaftW = w * 0.7;
        layers.push(addRoundRect(this.scene, -half + 12 + shaftLen / 2, 0, shaftLen, shaftW, 0xd7c8a8, 1, 3));
        layers.push(addRoundRect(this.scene, -half + 14 + shaftLen / 2 - shaftLen * 0.08, -shaftW * 0.18, shaftLen * 0.42, shaftW * 0.28, 0xf7efd8, 0.42, 2));

        const foreLen = L * 0.25;
        const foreW = w * 0.96;
        const foreCx = -half + 14 + shaftLen + foreLen / 2 + 2;
        layers.push(addRoundRect(this.scene, foreCx, 0, foreLen, foreW, st.forearm, 1, 3));
        layers.push(addRoundRect(this.scene, foreCx + foreLen * 0.04, -foreW * 0.18, foreLen * 0.54, foreW * 0.28, st.foreHi, 0.34, 2));

        const wrapLen = 22;
        const wrapW = Math.max(2.2, w * 0.5);
        const wrapCx = foreCx - foreLen * 0.28;
        layers.push(addRoundRect(this.scene, wrapCx, 0, wrapLen, wrapW, st.wrap, 0.9, 2));

        const inlay = this.scene.add.graphics();
        inlay.fillStyle(st.ringHi, 0.82);
        const inlayStart = foreCx - foreLen * 0.05;
        [0, 1, 2, 3].forEach((i) => {
            const cx = inlayStart + i * 9.5;
            inlay.beginPath();
            inlay.moveTo(cx, -2.2);
            inlay.lineTo(cx + 2.6, 0);
            inlay.lineTo(cx, 2.2);
            inlay.lineTo(cx - 2.6, 0);
            inlay.closePath();
            inlay.fillPath();
        });
        layers.push(inlay);

        const ringX = -half + L * 0.79;
        layers.push(addRoundRect(this.scene, ringX, 0, 6, w + 2.3, st.ring, 1, 1));
        layers.push(addRoundRect(this.scene, ringX + 0.8, -w * 0.14, 2.4, w * 0.3, st.ringHi, 0.58, 1));

        const buttCap = this.scene.add.graphics();
        buttCap.fillStyle(0x091015, 1);
        buttCap.fillCircle(-half + 5.2, 0, buttR * 0.68);
        buttCap.lineStyle(1, st.ring, 0.48);
        buttCap.strokeCircle(-half + 5.2, 0, buttR * 0.68);
        layers.push(buttCap);

        const ferruleLen = 12;
        const ferruleX = half - 22;
        layers.push(addRoundRect(this.scene, ferruleX, 0, ferruleLen, w * 0.68, st.ferrule, 1, 2));
        layers.push(addRoundRect(this.scene, ferruleX - ferruleLen * 0.25, -w * 0.28, ferruleLen * 0.45, w * 0.25, 0xffffff, 0.25, 1));

        const tipX = half - 8;
        layers.push(addRoundRect(this.scene, tipX, 0, 12, w * 0.48, 0xfafafa, 1, 2));
        const tipStroke = this.scene.add.graphics();
        tipStroke.lineStyle(1, st.tipEdge, 0.65);
        tipStroke.strokeRoundedRect(tipX - 6, (-w * 0.48) / 2, 12, w * 0.48, 2);
        layers.push(tipStroke);

        const markerX = tipX + 12;
        const aimMarker = this.scene.add.graphics();
        aimMarker.lineStyle(1.05, 0xf5f5f4, 0.84);
        aimMarker.strokeCircle(markerX, 0, 3.1);
        aimMarker.lineBetween(markerX - 5.4, 0, markerX - 2.1, 0);
        aimMarker.lineBetween(markerX + 2.1, 0, markerX + 5.4, 0);
        aimMarker.lineBetween(markerX, -5.4, markerX, -2.1);
        aimMarker.lineBetween(markerX, 2.1, markerX, 5.4);
        layers.push(aimMarker);

        this.container.add(layers);
        this.tipOffsetFromCenter = tipX + 6;
    }

    /**
     * shotAngle: hướng bi cái bay (rad). Gậy phía sau bi, đầu gậy hướng về tâm bi.
     * power: 0–22 — kéo lùi.
     */
    updatePosition(cueBall, shotAngle, power) {
        if (!cueBall) return;
        const tipReach = this.tipOffsetFromCenter ?? 80;
        const br = SETTINGS.BALL_RADIUS;
        const baseGap = tipReach + br + 7;
        const pullBack = Math.min((power || 0) * 2.75, 78);
        const gap = baseGap + pullBack;
        const cx = cueBall.x - Math.cos(shotAngle) * gap;
        const cy = cueBall.y - Math.sin(shotAngle) * gap;
        const rot = Phaser.Math.Angle.Between(cx, cy, cueBall.x, cueBall.y);
        this.container.setPosition(cx, cy);
        this.container.setRotation(rot);
    }

    setVisible(val) {
        this.container.setVisible(val);
    }
}

