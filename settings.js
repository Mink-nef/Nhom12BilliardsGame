/** Bán kính bi (pixel) — đồng bộ vật lý + vẽ */
export const SETTINGS = {
    BALL_RADIUS: 11.5,
    /**
     * Màu bi chuẩn WPA / Aramith Professional
     * Solids 1–7: Vàng, Xanh, Đỏ, Tím, Cam, Xanh lá, Nâu đỏ
     * 8 ball: Đen
     * Stripes 9–15: Sọc màu tương ứng với 1–7
     */
    BALL_COLORS: {
        // Solids - Vivid, WPA Standard
        1: 0xFFD700,    // Yellow - Bright Gold
        2: 0x0052CC,    // Blue - Deep Blue
        3: 0xEE3124,    // Red - Bright Red
        4: 0x9932CC,    // Purple - Deep Purple
        5: 0xFF6B35,    // Orange - Vibrant Orange
        6: 0x00A651,    // Green - Deep Green
        7: 0x5C2E0B,    // Maroon - Dark Brown/Maroon
        8: 0x1A1A1A,    // Black - Pure Black
        // Stripe colors (same as solids)
        9: 0xFFD700,    // Yellow stripe
        10: 0x0052CC,   // Blue stripe
        11: 0xEE3124,   // Red stripe
        12: 0x9932CC,   // Purple stripe
        13: 0xFF6B35,   // Orange stripe
        14: 0x00A651,   // Green stripe
        15: 0x5C2E0B    // Maroon stripe
    }
};

export const TABLE = {
    W: 800,
    H: 400,
    footSpot: { x: 612, y: 200 },
    cueStart: { x: 168, y: 200 },
    kitchenRight: 318
};

function shuffleRest(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export function getRackPositions(mode, footX, footY) {
    const r = SETTINGS.BALL_RADIUS;
    const spacing = r * 2 + 0.75;
    const dx = spacing * 0.866;

    if (mode === '8ball') {
        const rows = 5;
        const grid = [];
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col <= row; col++) {
                grid.push({
                    x: footX + row * dx,
                    y: footY + (col - row / 2) * spacing,
                    slot: { row, col }
                });
            }
        }
        const backRow = grid.filter((g) => g.slot.row === 4);
        const backLeft = backRow[0];
        const backRight = backRow[4];
        const centerThird = grid.find((g) => g.slot.row === 2 && g.slot.col === 1);
        const apex = grid.find((g) => g.slot.row === 0);

        const nums = [];
        for (let n = 1; n <= 15; n++) nums.push(n);
        const without = (a, ...xs) => a.filter((n) => !xs.includes(n));
        let pool = without(nums, 1, 8);
        const stripeCorner = Math.random() < 0.5;
        const solidCorner = !stripeCorner;
        const cornerLow = stripeCorner ? 9 : 2;
        const cornerHigh = solidCorner ? 7 : 10;
        pool = without(pool, cornerLow, cornerHigh);
        pool = shuffleRest(pool);

        const assign = new Map();
        assign.set(apex, 1);
        assign.set(centerThird, 8);
        assign.set(backLeft, cornerLow);
        assign.set(backRight, cornerHigh);

        let pi = 0;
        for (const g of grid) {
            if (assign.has(g)) continue;
            assign.set(g, pool[pi++]);
        }

        return grid.map((g) => ({
            x: g.x,
            y: g.y,
            number: assign.get(g)
        }));
    }

    if (mode === '9ball') {
        const layout = [
            { row: 0, col: 0, n: 1 },
            { row: 1, col: -0.5, n: null },
            { row: 1, col: 0.5, n: null },
            { row: 2, col: -1, n: null },
            { row: 2, col: 0, n: 9 },
            { row: 2, col: 1, n: null },
            { row: 3, col: -0.5, n: null },
            { row: 3, col: 0.5, n: null },
            { row: 4, col: 0, n: null }
        ];
        const rest = shuffleRest([2, 3, 4, 5, 6, 7, 8]);
        let i = 0;
        return layout.map((p) => {
            const num = p.n != null ? p.n : rest[i++];
            return {
                x: footX + p.row * dx,
                y: footY + p.col * spacing,
                number: num
            };
        });
    }

    if (mode === '10ball') {
        const rows = 4;
        const grid = [];
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col <= row; col++) {
                grid.push({
                    x: footX + row * dx,
                    y: footY + (col - row / 2) * spacing,
                    slot: { row, col }
                });
            }
        }
        const apex = grid.find((g) => g.slot.row === 0);
        const tenPos = grid.find((g) => g.slot.row === 2 && g.slot.col === 1);
        const pool = shuffleRest([2, 3, 4, 5, 6, 7, 8, 9]);
        const assign = new Map();
        assign.set(apex, 1);
        assign.set(tenPos, 10);
        let pi = 0;
        for (const g of grid) {
            if (!assign.has(g)) assign.set(g, pool[pi++]);
        }
        return grid.map((g) => ({
            x: g.x,
            y: g.y,
            number: assign.get(g)
        }));
    }

    return getRackPositions('8ball', footX, footY);
}

export function modeLabel(mode) {
    if (mode === '9ball') return '9-BALL';
    if (mode === '10ball') return '10-BALL';
    return '8-BALL';
}

export function isStripeNumber(n) {
    return n >= 9 && n <= 15;
}
