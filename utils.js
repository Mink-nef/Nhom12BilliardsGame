const V_EPS = 0.04;
const AV_EPS = 0.012;

export function areAllBallsStopped(cueBall, balls) {
    // Safe guard: check cueBall exists before accessing
    if (cueBall && cueBall.body) {
        const v = cueBall.body.velocity;
        if (!v) return true;  // If velocity doesn't exist, assume stopped
        if (Math.abs(v.x) > V_EPS || Math.abs(v.y) > V_EPS) return false;
        if (Math.abs(cueBall.body.angularVelocity || 0) > AV_EPS) return false;
    }

    if (balls && Array.isArray(balls)) {
        for (const b of balls) {
            if (!b || !b.active || !b.body) continue;
            const v = b.body.velocity;
            if (!v) continue;
            if (Math.abs(v.x) > V_EPS || Math.abs(v.y) > V_EPS) return false;
            if (Math.abs(b.body.angularVelocity || 0) > AV_EPS) return false;
        }
    }

    return true;
}

// Hàm tính toán hướng đánh (hỗ trợ vẽ đường kẻ định hướng nếu cần sau này)
export function getHitVector(scene, startX, startY, endX, endY) {
    const angle = Phaser.Math.Angle.Between(startX, startY, endX, endY);
    const dist = Phaser.Math.Distance.Between(startX, startY, endX, endY);
    return { angle, dist };
}