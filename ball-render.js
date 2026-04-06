import { SETTINGS } from './settings.js';

/**
 * Professional ball visuals: shade + dual highlight + gloss shine
 * Creates realistic 3D sphere appearance with proper lighting.
 */
export function attachBallVisuals(scene, ball, { isCue }) {
    const r = SETTINGS.BALL_RADIUS;
    const base = ball.depth || 200;

    // Enhanced drop shadow (more dramatic depth)
    const shade = scene.add.circle(ball.x + 1.5, ball.y + 3.2, r * 0.92, 0x000000, 0.35);
    shade.setDepth(base - 3);

    // Main specular highlight (top-left, enhanced)
    const spec = scene.add.circle(
        ball.x - r * 0.38,
        ball.y - r * 0.45,
        r * 0.52,
        0xffffff,
        isCue ? 0.55 : 0.32
    );
    spec.setDepth(base + 3);

    // Secondary gloss shine (bright spot for 3D effect)
    const gloss = scene.add.circle(
        ball.x - r * 0.25,
        ball.y - r * 0.55,
        r * 0.26,
        0xffffff,
        isCue ? 0.72 : 0.45
    );
    gloss.setDepth(base + 4);

    // Rim edge highlight (sphere definition)
    const rim = scene.add.circle(ball.x, ball.y, r * 0.88, 0xffffff, 0);
    rim.setStrokeStyle(1.4, 0xffffff, isCue ? 0.25 : 0.15);
    rim.setDepth(base + 2);

    // Dark inner circle for depth perception
    const inner = scene.add.circle(ball.x, ball.y, r * 0.65, 0x000000, 0);
    inner.setStrokeStyle(1.3, 0x333333, isCue ? 0.22 : 0.13);
    inner.setDepth(base + 1);

    ball.setData('ballShade', shade);
    ball.setData('ballSpec', spec);
    ball.setData('ballGloss', gloss);
    ball.setData('ballRim', rim);
    ball.setData('ballInner', inner);
}

export function syncBallVisuals(ball) {
    if (!ball) return;
    const r = SETTINGS.BALL_RADIUS;
    const shade = ball.getData('ballShade');
    const spec = ball.getData('ballSpec');
    const gloss = ball.getData('ballGloss');
    const rim = ball.getData('ballRim');
    const inner = ball.getData('ballInner');
    
    if (shade) shade.setPosition(ball.x + 2, ball.y + 2.8);
    if (spec) spec.setPosition(ball.x - r * 0.35, ball.y - r * 0.42);
    if (gloss) gloss.setPosition(ball.x - r * 0.28, ball.y - r * 0.52);
    if (rim) rim.setPosition(ball.x, ball.y);
    if (inner) inner.setPosition(ball.x, ball.y);
}

export function destroyBallVisuals(go) {
    if (!go || !go.getData) return;
    ['ballShade', 'ballSpec', 'ballGloss', 'ballRim', 'ballInner'].forEach((k) => {
        const o = go.getData(k);
        if (o && o.destroy) o.destroy();
        go.setData(k, null);
    });
}
