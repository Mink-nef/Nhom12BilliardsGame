import * as auth from './auth.js';
import { SETTINGS, getRackPositions, modeLabel, TABLE } from './settings.js';
import { areAllBallsStopped } from './utils.js';
import { PoolCue, CUE_STYLES } from './cue.js';
import { drawTableDecor, buildRails, buildPocketSensors, POCKETS } from './table.js';
import { attachBallVisuals, syncBallVisuals, destroyBallVisuals } from './ball-render.js';
import { computeAimPreview } from './aim.js';

window.addEventListener('load', () => {
    const socket = io();

    const authScreen = document.getElementById('auth-screen');
    const mainMenu = document.getElementById('main-menu');
    const lobbyMenu = document.getElementById('lobby-menu');
    const gameUI = document.getElementById('game-ui');
    const createModal = document.getElementById('create-room-modal');
    const joinPassModal = document.getElementById('join-pass-modal');
    const offlineModeSelect = document.getElementById('offline-mode-select');
    const welcomeName = document.getElementById('welcome-name');

    let game = null;
    let cueBall = null;
    let poolCue = null;
    let balls = [];
    let aimGraphics = null;
    
    // Aiming state - REDESIGNED with proper initialization
    let aimState = {
        isAiming: false,
        isCharging: false,
        angle: 0,
        power: 0,
        lockedAngle: null,
        lastGoodX: TABLE.cueStart.x,
        lastGoodY: TABLE.cueStart.y
    };
    
    // Mouse/Pointer state
    let pointerState = {
        isDown: false,
        currentX: 0,
        currentY: 0,
        insideTable: false
    };
    
    let chargingCueAim = false;
    const MAX_POWER = 22;
    const POWER_MUL = 0.11;
    const MIN_SHOT_POWER = 0.42;
    const MAX_PULL_DISTANCE = 300;
    const AIM_DEAD_ZONE = 0.001;
    const AIM_DASH = 8;
    const AIM_GAP = 6;
    const POCKET_CAPTURE_RADIUS = SETTINGS.BALL_RADIUS + 11;
    const POCKET_SINK_DURATION = 220;
    const GRAZE_CONTACT_MIN = 0.08;
    const GRAZE_CONTACT_MAX = 0.42;
    const POCKET_ASSIST = {
        cornerNear: SETTINGS.BALL_RADIUS * 2.2,
        sideNear: SETTINGS.BALL_RADIUS * 1.78,
        cornerSink: SETTINGS.BALL_RADIUS * 1.46,
        sideSink: SETTINGS.BALL_RADIUS * 1.18,
        minApproach: 0.16,
        pull: 0.22,
        slowdown: 0.76
    };
    const SPIN_PHYSICS = {
        squirtAngle: Phaser.Math.DegToRad(2.35),
        swerveCurve: 0.0044,
        swerveDecay: 0.991,
        sideDecay: 0.994,
        verticalDecay: 0.992,
        slideDecay: 0.987,
        rollingTransfer: 0.024,
        rollBlend: 0.042,
        naturalRoll: 0.3,
        stunWindow: 0.08,
        followCarry: 1.28,
        drawCarry: 1.44,
        throwBase: 0.31,
        throwSpin: 0.36,
        railContactSpin: 1.15,
        railFriction: 0.26,
        railAngleEffect: 0.42,
        railSpeedEffect: 0.12,
        railSpinDecay: 0.72,
        objectSpinTransfer: 0.1
    };
    
    let currentRoomId = null;
    let cueBallRecovering = false;
    let lastCueBallPocketMs = 0;
    let isOnline = false;
    let myTurn = false;
    let turnTimeLeft = 0;
    let turnTimeMax = 120;
    let lastNetworkUpdateMs = 0;
    const NETWORK_UPDATE_INTERVAL = 100;
    let playerRole = null;
    let currentGameMode = '8ball';
    let selectedCueIndex = 0;
    let pendingJoinRoomId = null;
    let spinKnobInited = false;
    let chatInited = false;

    function displayName() {
        return auth.getDisplayName() || 'Cơ thủ';
    }

    function showAuth() {
        authScreen.style.display = 'flex';
        mainMenu.style.display = 'none';
    }

    function showMainAfterAuth() {
        authScreen.style.display = 'none';
        mainMenu.style.display = 'flex';
        welcomeName.textContent = displayName();
    }

    function hideOverlays() {
        [mainMenu, lobbyMenu, createModal, joinPassModal].forEach((el) => {
            if (el) el.style.display = 'none';
        });
    }

    document.getElementById('tab-login').onclick = () => {
        document.getElementById('form-login').style.display = 'block';
        document.getElementById('form-register').style.display = 'none';
        document.getElementById('tab-login').classList.add('active');
        document.getElementById('tab-register').classList.remove('active');
    };
    document.getElementById('tab-register').onclick = () => {
        document.getElementById('form-login').style.display = 'none';
        document.getElementById('form-register').style.display = 'block';
        document.getElementById('tab-register').classList.add('active');
        document.getElementById('tab-login').classList.remove('active');
    };

    document.getElementById('btn-login').onclick = async () => {
        const el = document.getElementById('auth-error-login');
        el.textContent = '';
        try {
            await auth.login(
                document.getElementById('login-user').value,
                document.getElementById('login-pass').value
            );
            showMainAfterAuth();
        } catch (e) {
            el.textContent = e.message || 'Lỗi đăng nhập';
        }
    };

    document.getElementById('btn-register').onclick = async () => {
        const el = document.getElementById('auth-error-reg');
        el.textContent = '';
        try {
            await auth.register(
                document.getElementById('reg-user').value,
                document.getElementById('reg-pass').value,
                document.getElementById('reg-display').value
            );
            await auth.login(
                document.getElementById('reg-user').value,
                document.getElementById('reg-pass').value
            );
            showMainAfterAuth();
        } catch (e) {
            el.textContent = e.message || 'Lỗi đăng ký';
        }
    };

    document.getElementById('btn-logout').onclick = () => {
        auth.logout();
        showAuth();
    };

    if (auth.isLoggedIn()) showMainAfterAuth();
    else showAuth();

    function buildCueThumbs() {
        const row = document.getElementById('cue-thumb-row');
        row.innerHTML = '';
        CUE_STYLES.forEach((st, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'cue-thumb' + (i === 0 ? ' selected' : '');
            b.title = st.name;
            b.style.background = `linear-gradient(90deg, #${st.shaft.toString(16).padStart(6, '0')}, #${st.forearm.toString(16).padStart(6, '0')})`;
            b.onclick = () => {
                selectedCueIndex = i;
                row.querySelectorAll('.cue-thumb').forEach((x, j) => x.classList.toggle('selected', j === i));
                if (poolCue) poolCue.applyStyle(i);
            };
            row.appendChild(b);
        });
    }
    buildCueThumbs();

    document.getElementById('btn-exit-game').onclick = () => {
        if (isOnline && currentRoomId) socket.emit('leave-room', currentRoomId);
        window.location.reload();
    };

    document.getElementById('btn-offline').onclick = () => {
        isOnline = false;
        currentRoomId = null;
        playerRole = 'p1';
        myTurn = true;
        currentGameMode = offlineModeSelect.value || '8ball';
        startBattle(displayName(), 'MÁY (OFFLINE)');
    };

    document.getElementById('btn-show-online').onclick = () => {
        hideOverlays();
        lobbyMenu.style.display = 'flex';
        socket.emit('get-rooms');
    };

    document.getElementById('btn-back-main').onclick = () => {
        lobbyMenu.style.display = 'none';
        mainMenu.style.display = 'flex';
    };

    document.getElementById('btn-close-create').onclick = () => {
        createModal.style.display = 'none';
        lobbyMenu.style.display = 'flex';
    };

    document.getElementById('btn-open-create').onclick = () => {
        hideOverlays();
        createModal.style.display = 'flex';
    };

    document.getElementById('btn-create-confirm').onclick = () => {
        socket.emit('create-room', {
            name: document.getElementById('room-name-input').value || 'Phòng bida',
            host: displayName(),
            mode: document.getElementById('online-game-mode-select').value,
            pass: document.getElementById('room-pass-input').value
        });
    };

    socket.on('update-room-list', (rooms) => {
        const list = document.getElementById('room-list');
        list.innerHTML = rooms.length ? '' : "<p class='room-empty'>Chưa có phòng — tạo mới hoặc đợi...</p>";
        rooms.forEach((r) => {
            const item = document.createElement('div');
            item.className = 'room-item';
            const cnt = Number(r.count ?? r.playerCount) || 0;
            const isFull = cnt >= 2;
            item.innerHTML = `
                <div class="room-info">
                    <b>${r.hasPass ? 'ðŸ”’' : 'ðŸ”“'} ${escapeHtml(r.name)}</b>
                    <small>${escapeHtml(String(r.mode).toUpperCase())}</small>
                </div>
                <div class="room-right">
                    <span class="room-count">${cnt}/2</span>
                    <button type="button" class="menu-btn primary join-mini" data-room="${escapeHtml(r.id)}" data-pass="${r.hasPass ? '1' : '0'}" ${isFull ? 'disabled' : ''}>
                        ${isFull ? 'ĐẦY' : 'VÀO'}
                    </button>
                </div>`;
            const btn = item.querySelector('.join-mini');
            if (!isFull) {
                btn.onclick = () => {
                    const id = btn.getAttribute('data-room');
                    const need = btn.getAttribute('data-pass') === '1';
                    tryJoinRoom(id, need);
                };
            }
            list.appendChild(item);
        });
    });

    function escapeHtml(s) {
        const d = document.createElement('div');
        d.textContent = s;
        return d.innerHTML;
    }

    function tryJoinRoom(roomId, hasPass) {
        if (hasPass) {
            pendingJoinRoomId = roomId;
            document.getElementById('join-pass-input').value = '';
            document.getElementById('join-pass-error').textContent = '';
            joinPassModal.style.display = 'flex';
            return;
        }
        socket.emit('join-room', { roomId, playerName: displayName(), pass: '' });
    }

    document.getElementById('btn-join-pass-cancel').onclick = () => {
        pendingJoinRoomId = null;
        joinPassModal.style.display = 'none';
        lobbyMenu.style.display = 'flex';
    };

    document.getElementById('btn-join-pass-confirm').onclick = () => {
        const err = document.getElementById('join-pass-error');
        err.textContent = '';
        if (!pendingJoinRoomId) return;
        const pass = document.getElementById('join-pass-input').value;
        if (!pass.trim()) {
            err.textContent = 'Nhập mật khẩu phòng.';
            return;
        }
        socket.emit('join-room', {
            roomId: pendingJoinRoomId,
            playerName: displayName(),
            pass: pass.trim()
        });
        pendingJoinRoomId = null;
        joinPassModal.style.display = 'none';
    };

    socket.on('join-success', (data) => {
        currentRoomId = data.roomId;
        playerRole = data.role;
        currentGameMode = data.mode;
        isOnline = true;
        myTurn = data.role === 'p1';
        const self = displayName();
        if (data.role === 'p1') startBattle(self, 'Đang chờ...');
        else startBattle('Đang tải...', self);
        createModal.style.display = 'none';
        lobbyMenu.style.display = 'none';
    });

    socket.on('error-msg', (msg) => alert('❌ ' + msg));

    socket.on('opponent-disconnected', () => {
        appendChatMessage({ text: 'Opponent left the room.', system: true });
        alert('Đối thủ đã thoát. Phòng đóng.');
        window.location.reload();
    });

    socket.on('player-update', (data) => {
        document.getElementById('p1-name').innerText = data.p1;
        document.getElementById('p2-name').innerText = data.p2 || 'Chờ đối thủ...';
        if (data.p2) {
            myTurn = playerRole === 'p1';
            updateTurnUI();
            appendChatMessage({ text: `${data.p2} joined the table.`, system: true });
        }
    });

    socket.on('chat-message', (data) => {
        appendChatMessage({ sender: data.sender, text: data.text });
    });

    function updateTurnUI() {
        const p1Active =
            (myTurn && playerRole === 'p1') || (!myTurn && playerRole === 'p2');
        document.getElementById('p1-card').classList.toggle('active-turn', p1Active);
        document.getElementById('p2-card').classList.toggle('active-turn', !p1Active);
        const pill = document.getElementById('turn-pill');
        if (pill) pill.textContent = myTurn ? 'Lượt của bạn' : 'Đối thủ đang đánh';
    }

    function startBattle(p1, p2) {
        hideOverlays();
        gameUI.style.display = 'flex';
        resetAimState();
        const chatLog = document.getElementById('chat-log');
        if (chatLog) chatLog.innerHTML = '';
        document.getElementById('p1-name').innerText = p1;
        document.getElementById('p2-name').innerText = p2;
        const modeEl = document.getElementById('mode-display-title');
        if (modeEl) modeEl.innerText = modeLabel(currentGameMode);
        updateTurnUI();
        showGameHud(true);
        initChatUi();
        setChatOnlineState(isOnline);
        appendChatMessage({
            text: isOnline ? 'Đã vào phòng online. Chat đã sẵn sàng.' : 'Offline mode: chat tạm tắt.',
            system: true
        });
        bindSpinHudOnly();
        setTimeout(initPhaser, 200);
    }

    function appendChatMessage({ sender, text, system = false }) {
        const log = document.getElementById('chat-log');
        if (!log) return;
        const row = document.createElement('div');
        row.className = 'chat-entry' + (system ? ' system' : '');
        row.innerHTML = system ? escapeHtml(text) : `<strong>${escapeHtml(sender || 'Table')}</strong>: ${escapeHtml(text)}`;
        log.appendChild(row);
        log.scrollTop = log.scrollHeight;
    }

    function setChatOnlineState(online) {
        const panel = document.getElementById('chat-panel');
        const status = document.getElementById('chat-status');
        const input = document.getElementById('chat-input');
        const btn = document.getElementById('chat-send-btn');
        if (!panel || !status || !input || !btn) return;
        panel.classList.toggle('offline', !online);
        status.textContent = online ? 'Online' : 'Offline';
        input.disabled = !online;
        btn.disabled = !online;
        input.placeholder = online ? 'Nhắn gì đó cho đối thủ...' : 'Chat chỉ bật khi chơi online';
    }

    function initChatUi() {
        if (chatInited) return;
        chatInited = true;
        const input = document.getElementById('chat-input');
        const btn = document.getElementById('chat-send-btn');
        const title = document.querySelector('.chat-title');
        if (!input || !btn) return;
        if (title) title.textContent = 'Bàn chat';
        btn.textContent = 'Gửi';

        const submit = () => {
            if (!isOnline || !currentRoomId) return;
            const text = String(input.value || '').trim();
            if (!text) return;
            socket.emit('chat-message', { roomId: currentRoomId, text });
            input.value = '';
        };

        btn.onclick = submit;
        input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                submit();
            }
        });
    }

    function getSpinHud() {
        const knob = document.getElementById('spin-knob');
        if (!knob) return { x: 0, y: 0 };
        const tx = knob.dataset.dx || '0';
        const ty = knob.dataset.dy || '0';
        let nx = parseFloat(tx, 10) / 18;
        let ny = parseFloat(ty, 10) / 18;
        const m = Math.min(1, Math.hypot(nx, ny));
        const L = Math.hypot(nx, ny) || 1;
        return { x: (nx / L) * m, y: (ny / L) * m };
    }

    function setPowerBar(p) {
        const el = document.getElementById('power-fill');
        if (el) el.style.width = `${Math.min(100, (p / MAX_POWER) * 100)}%`;
    }

    function initSpinKnobDrag() {
        const rim = document.getElementById('spin-rim');
        const knob = document.getElementById('spin-knob');
        if (!rim || !knob || spinKnobInited) return;
        spinKnobInited = true;
        const maxD = 18;
        let drag = false;
        const apply = (clientX, clientY) => {
            const r = rim.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            let dx = clientX - cx;
            let dy = clientY - cy;
            const d = Math.hypot(dx, dy);
            if (d > maxD) {
                dx = (dx / d) * maxD;
                dy = (dy / d) * maxD;
            }
            knob.style.transform = `translate(${dx}px, ${dy}px)`;
            knob.dataset.dx = String(dx);
            knob.dataset.dy = String(dy);
        };
        knob.addEventListener('pointerdown', (e) => {
            drag = true;
            knob.setPointerCapture(e.pointerId);
        });
        knob.addEventListener('pointermove', (e) => {
            if (!drag) return;
            apply(e.clientX, e.clientY);
        });
        knob.addEventListener('pointerup', () => {
            drag = false;
        });
        knob.addEventListener('pointercancel', () => {
            drag = false;
        });
    }

    function bindSpinHudOnly() {
        initSpinKnobDrag();
    }

    function showGameHud(show) {
        const hud = document.getElementById('table-hud');
        if (hud) hud.classList.toggle('visible', show);
    }

    function resetAimState() {
        aimState.isAiming = false;
        aimState.isCharging = false;
        aimState.power = 0;
        aimState.lockedAngle = null;
        pointerState.isDown = false;
        setPowerBar(0);
    }

    function updateAimAngleFromPointer() {
        if (!cueBall) return;
        const dx = pointerState.currentX - cueBall.x;
        const dy = pointerState.currentY - cueBall.y;
        if (!isFinite(dx) || !isFinite(dy)) return;
        if (Math.abs(dx) < AIM_DEAD_ZONE && Math.abs(dy) < AIM_DEAD_ZONE) return;
        const nextAngle = Math.atan2(dy, dx);
        if (isFinite(nextAngle) && !isNaN(nextAngle)) {
            if (!aimState.isCharging) {
                aimState.angle = nextAngle;
            }
        }
    }

    function updatePointerFromClient(scene, clientX, clientY) {
        if (!cueBall || !game || !game.canvas) return;
        const canvas = game.canvas;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const canvasX = (clientX - rect.left) * scaleX;
        const canvasY = (clientY - rect.top) * scaleY;
        const camera = scene.cameras.main;
        if (!camera) return;

        pointerState.currentX = camera.scrollX + canvasX / camera.zoom;
        pointerState.currentY = camera.scrollY + canvasY / camera.zoom;
        pointerState.insideTable =
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom;
    }

    function getNearestPocket(x, y) {
        let best = null;
        let bestDist = Infinity;
        POCKETS.forEach((p) => {
            const d = Math.hypot(x - p.x, y - p.y);
            if (d < bestDist) {
                bestDist = d;
                best = p;
            }
        });
        return best;
    }

    function drawDashedLine(g, x1, y1, x2, y2, dash = AIM_DASH, gap = AIM_GAP) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len <= 0.01) return;

        const ux = dx / len;
        const uy = dy / len;
        let dist = 0;
        while (dist < len) {
            const from = dist;
            const to = Math.min(len, dist + dash);
            g.beginPath();
            g.moveTo(x1 + ux * from, y1 + uy * from);
            g.lineTo(x1 + ux * to, y1 + uy * to);
            g.strokePath();
            dist += dash + gap;
        }
    }

    function resolveThinBallCollision(bodyA, bodyB) {
        if (!bodyA || !bodyB || !bodyA.velocity || !bodyB.velocity) return;
        if (bodyA.isSensor || bodyB.isSensor) return;

        const ax = bodyA.position.x;
        const ay = bodyA.position.y;
        const bx = bodyB.position.x;
        const by = bodyB.position.y;
        let nx = bx - ax;
        let ny = by - ay;
        const dist = Math.hypot(nx, ny) || 1;
        nx /= dist;
        ny /= dist;

        const vaN = bodyA.velocity.x * nx + bodyA.velocity.y * ny;
        const vbN = bodyB.velocity.x * nx + bodyB.velocity.y * ny;
        const rvx = bodyA.velocity.x - bodyB.velocity.x;
        const rvy = bodyA.velocity.y - bodyB.velocity.y;
        const relSpeed = Math.hypot(rvx, rvy);
        if (relSpeed < 0.18) return;

        const closing = vaN - vbN;
        if (closing <= 0.02) return;

        const normalShare = Math.abs(closing) / relSpeed;
        if (normalShare < GRAZE_CONTACT_MIN || normalShare > GRAZE_CONTACT_MAX) return;

        const taX = bodyA.velocity.x - vaN * nx;
        const taY = bodyA.velocity.y - vaN * ny;
        const tbX = bodyB.velocity.x - vbN * nx;
        const tbY = bodyB.velocity.y - vbN * ny;
        const transfer = 0.985;

        bodyA.gameObject?.setVelocity(taX + vbN * nx * transfer, taY + vbN * ny * transfer);
        bodyB.gameObject?.setVelocity(tbX + vaN * nx * transfer, tbY + vaN * ny * transfer);

        const overlap = Math.max(0, SETTINGS.BALL_RADIUS * 2 - dist);
        if (overlap > 0.001) {
            const separate = overlap * 0.52;
            bodyA.gameObject?.setPosition(ax - nx * separate, ay - ny * separate);
            bodyB.gameObject?.setPosition(bx + nx * separate, by + ny * separate);
        }
    }

    function shouldCapturePocket(ball, pocket) {
        const metrics = getPocketCaptureMetrics(ball, pocket);
        if (!metrics) return false;
        return metrics.captureReady;
    }

    function getPocketCaptureMetrics(ball, pocket) {
        if (!ball || !ball.body || !pocket) return false;
        const dx = ball.x - pocket.x;
        const dy = ball.y - pocket.y;
        const dist = Math.hypot(dx, dy);
        const speed = Math.hypot(ball.body.velocity.x, ball.body.velocity.y);
        const toPocketX = pocket.x - ball.x;
        const toPocketY = pocket.y - ball.y;
        const toPocketLen = Math.max(0.0001, Math.hypot(toPocketX, toPocketY));
        const dirX = toPocketX / toPocketLen;
        const dirY = toPocketY / toPocketLen;
        const speedSafe = Math.max(speed, 0.0001);
        const approach = (ball.body.velocity.x * dirX + ball.body.velocity.y * dirY) / speedSafe;

        if (pocket.kind === 'side') {
            const horizontalWindow = SETTINGS.BALL_RADIUS * 0.92 + speed * 0.18;
            const lipDepth = pocket.r + SETTINGS.BALL_RADIUS * 0.42 + Math.min(2.8, speed * 0.2);
            const nearLip =
                Math.abs(dx) <= horizontalWindow &&
                Math.abs(dy) <= lipDepth &&
                dist <= POCKET_ASSIST.sideNear;
            const captureReady =
                nearLip &&
                dist <= POCKET_ASSIST.sideSink &&
                (approach >= POCKET_ASSIST.minApproach || speed < 0.28);

            return {
                dist,
                speed,
                approach,
                dirX,
                dirY,
                nearLip,
                captureReady
            };
        }

        const jawWindow = pocket.r + SETTINGS.BALL_RADIUS * 1.45;
        const nearLip =
            dist <= POCKET_ASSIST.cornerNear &&
            Math.abs(dx) <= jawWindow &&
            Math.abs(dy) <= jawWindow;
        const captureReady =
            nearLip &&
            dist <= POCKET_ASSIST.cornerSink &&
            (approach >= POCKET_ASSIST.minApproach || speed < 0.34);

        return {
            dist,
            speed,
            approach,
            dirX,
            dirY,
            nearLip,
            captureReady
        };
    }

    function applyPocketAssist(ball, pocket) {
        const metrics = getPocketCaptureMetrics(ball, pocket);
        if (!metrics || !metrics.nearLip || !ball.body) return false;

        const nearLimit = pocket.kind === 'side' ? POCKET_ASSIST.sideNear : POCKET_ASSIST.cornerNear;
        const sinkLimit = pocket.kind === 'side' ? POCKET_ASSIST.sideSink : POCKET_ASSIST.cornerSink;
        const proximity = Phaser.Math.Clamp((nearLimit - metrics.dist) / Math.max(0.0001, nearLimit - sinkLimit), 0, 1);
        const alignment = Phaser.Math.Clamp((metrics.approach + 0.18) / 1.18, 0, 1);
        const assist = proximity * (0.45 + alignment * 0.55);

        if (assist <= 0.01) return metrics.captureReady;

        const vx = ball.body.velocity.x;
        const vy = ball.body.velocity.y;
        const toward = Math.max(0, vx * metrics.dirX + vy * metrics.dirY);
        const outwardX = vx - metrics.dirX * toward;
        const outwardY = vy - metrics.dirY * toward;
        const pull = POCKET_ASSIST.pull * assist;
        const damp = 1 - (1 - POCKET_ASSIST.slowdown) * assist;

        ball.setVelocity(
            outwardX * damp + metrics.dirX * (toward * (0.96 + assist * 0.14) + pull),
            outwardY * damp + metrics.dirY * (toward * (0.96 + assist * 0.14) + pull)
        );

        return metrics.captureReady || (assist > 0.88 && metrics.approach > -0.08);
    }

    function ensureCueSpinState() {
        if (!cueBall) return null;
        let state = cueBall.getData('spinState');
        if (!state) {
            state = {
                side: 0,
                vertical: 0,
                active: false,
                collidedObject: false,
                sliding: 0,
                launched: false,
                roll: SPIN_PHYSICS.naturalRoll,
                phase: 'rolling',
                stunError: 0
            };
            cueBall.setData('spinState', state);
        }
        return state;
    }

    function resetCueSpinState() {
        const state = ensureCueSpinState();
        if (!state) return;
        state.side = 0;
        state.vertical = 0;
        state.active = false;
        state.collidedObject = false;
        state.sliding = 0;
        state.launched = false;
        state.roll = SPIN_PHYSICS.naturalRoll;
        state.phase = 'rolling';
        state.stunError = 0;
    }

    function updateCueMotionPhase(state, speed) {
        const naturalRoll = SPIN_PHYSICS.naturalRoll;
        const stunError = state.roll - naturalRoll;
        state.stunError = stunError;

        if (speed < 0.12) {
            state.phase = 'settling';
        } else if (state.sliding > 0.18) {
            state.phase = 'sliding';
        } else if (Math.abs(stunError) > SPIN_PHYSICS.stunWindow) {
            state.phase = stunError > 0 ? 'follow' : 'draw';
        } else {
            state.phase = 'rolling';
        }
    }

    function beginPocketCapture(ball, pocket) {
        if (!ball || !ball.active || !ball.body) return;
        if (ball.getData('pocketing')) return;
        const targetPocket = pocket || getNearestPocket(ball.x, ball.y);
        if (!targetPocket) return;

        ball.setData('pocketing', {
            pocket: targetPocket,
            startedAt: performance.now(),
            startX: ball.x,
            startY: ball.y
        });

        ball.body.isSensor = true;
        ball.body.collisionFilter.mask = 0;
        ball.setVelocity(0, 0);
        ball.setAngularVelocity(0);
    }

    function removeObjectBall(scene, ball) {
        if (!ball) return;
        ball.setActive(false);
        ball.setVisible(false);

        const tx = ball.getData('txt');
        const shadowTx = ball.getData('shadowTxt');
        if (tx && tx.destroy) tx.destroy();
        if (shadowTx && shadowTx.destroy) shadowTx.destroy();

        destroyBallVisuals(ball);
        if (ball.body && scene.matter.world) {
            scene.matter.world.remove(ball.body);
        }
        balls = balls.filter((x) => x !== ball);
    }

    function finishPocketCapture(scene, ball, pocketing) {
        ball.setData('pocketing', null);

        const isCue = ball.getData('isCue') === true || ball.getData('num') === 0;
        if (isCue && ball === cueBall) {
            cueBallRecovering = true;
            ball.body.isSensor = false;
            ball.body.collisionFilter.mask = 0xffffffff;
            ball.setVisible(true);
            ball.setActive(true);
            ball.setAlpha(1);
            ball.setPosition(TABLE.cueStart.x, TABLE.cueStart.y);
            ball.setVelocity(0, 0);
            ball.setAngularVelocity(0);
            syncBallVisuals(ball);
            resetAimState();
            resetCueSpinState();
            setTimeout(() => {
                cueBallRecovering = false;
            }, 160);
            return;
        }

        removeObjectBall(scene, ball);
    }

    function updatePocketedBall(scene, ball) {
        const pocketing = ball && ball.getData ? ball.getData('pocketing') : null;
        if (!pocketing || !ball) return;

        const t = Math.min(1, (performance.now() - pocketing.startedAt) / POCKET_SINK_DURATION);
        const ease = 1 - Math.pow(1 - t, 3);
        const nx = Phaser.Math.Linear(pocketing.startX, pocketing.pocket.x, ease);
        const ny = Phaser.Math.Linear(pocketing.startY, pocketing.pocket.y, ease);
        ball.setPosition(nx, ny);
        ball.setVelocity(0, 0);
        ball.setAngularVelocity((ball.body?.angularVelocity || 0) * 0.75);
        ball.setAlpha(1 - ease * 0.82);
        syncBallVisuals(ball);

        if (t >= 1) {
            finishPocketCapture(scene, ball, pocketing);
        }
    }

    function updatePocketCaptures(scene) {
        const activeBalls = [];
        if (cueBall && cueBall.body) activeBalls.push(cueBall);
        if (balls && Array.isArray(balls)) {
            balls.forEach((ball) => {
                if (ball && ball.body) activeBalls.push(ball);
            });
        }

        activeBalls.forEach((ball) => {
            const pocketing = ball.getData('pocketing');
            if (pocketing) {
                updatePocketedBall(scene, ball);
                return;
            }

            const pocket = getNearestPocket(ball.x, ball.y);
            if (!pocket) return;
            const readyToCapture = applyPocketAssist(ball, pocket);
            if (readyToCapture || shouldCapturePocket(ball, pocket)) {
                beginPocketCapture(ball, pocket);
            }
        });
    }

    function handleCueObjectSpin(cueBody, objectBody) {
        if (!cueBall || cueBody !== cueBall.body || !objectBody?.gameObject) return;
        const state = ensureCueSpinState();
        if (!state || !state.active) return;

        const cueSpeed = Math.hypot(cueBody.velocity.x, cueBody.velocity.y);
        if (cueSpeed < 0.12) return;

        const target = objectBody.gameObject;
        const nx = target.x - cueBall.x;
        const ny = target.y - cueBall.y;
        const len = Math.hypot(nx, ny) || 1;
        const normalX = nx / len;
        const normalY = ny / len;
        const tangentX = -normalY;
        const tangentY = normalX;
        const speedFactor = Math.min(1, cueSpeed / 15);
        const incomingX = cueBody.velocity.x / cueSpeed;
        const incomingY = cueBody.velocity.y / cueSpeed;
        const fullness = Phaser.Math.Clamp(incomingX * normalX + incomingY * normalY, 0, 1);
        const cutAmount = Math.sqrt(Math.max(0, 1 - fullness * fullness));
        const stunFactor = Phaser.Math.Clamp(1 - Math.abs(state.vertical) * 0.72, 0.22, 1);
        const cutSign = Math.sign(incomingX * tangentX + incomingY * tangentY) || 1;
        const cit =
            SPIN_PHYSICS.throwBase *
            cutAmount *
            stunFactor *
            (0.45 + 0.55 * (1 - 0.35 * speedFactor));
        const spinThrow =
            SPIN_PHYSICS.throwSpin *
            state.side *
            cutAmount *
            (0.3 + 0.7 * fullness) *
            speedFactor;
        const totalThrow = cutSign * cit - spinThrow;
        const carryMag =
            (state.vertical >= 0 ? SPIN_PHYSICS.followCarry : SPIN_PHYSICS.drawCarry) *
            Math.abs(state.vertical) *
            fullness *
            speedFactor;

        cueBall.setVelocity(
            cueBody.velocity.x + normalX * carryMag * state.vertical + tangentX * totalThrow * 0.18,
            cueBody.velocity.y + normalY * carryMag * state.vertical + tangentY * totalThrow * 0.18
        );

        target.setVelocity(
            objectBody.velocity.x + tangentX * totalThrow,
            objectBody.velocity.y + tangentY * totalThrow
        );
        target.setAngularVelocity((target.body.angularVelocity || 0) + state.side * SPIN_PHYSICS.objectSpinTransfer * speedFactor);

        state.collidedObject = true;
        state.side *= 0.56;
        state.vertical *= 0.52;
        state.sliding *= 0.48;
        state.roll = Phaser.Math.Linear(state.roll, SPIN_PHYSICS.naturalRoll + state.vertical * 0.18, 0.44);
        state.active = Math.abs(state.side) > 0.02 || Math.abs(state.vertical) > 0.02;
    }

    function handleCueRailSpin(cueBody, railBody) {
        if (!cueBall || cueBody !== cueBall.body) return;
        const state = ensureCueSpinState();
        if (!state || !state.active) return;

        const tangentX = Math.cos(railBody.angle || 0);
        const tangentY = Math.sin(railBody.angle || 0);
        let normalX = -tangentY;
        let normalY = tangentX;
        const vDotN = cueBody.velocity.x * normalX + cueBody.velocity.y * normalY;
        if (vDotN > 0) {
            normalX *= -1;
            normalY *= -1;
        }

        const vTan = cueBody.velocity.x * tangentX + cueBody.velocity.y * tangentY;
        const vNor = cueBody.velocity.x * normalX + cueBody.velocity.y * normalY;
        const railSpeed = Math.hypot(cueBody.velocity.x, cueBody.velocity.y);
        const speedFactor = Math.min(1, railSpeed / 16);
        const steepness = Phaser.Math.Clamp(Math.abs(vNor) / Math.max(0.0001, railSpeed), 0, 1);
        const running = Math.sign(state.side) === Math.sign(vTan) ? 1 : -1;
        const railSpinSurface = state.side * SPIN_PHYSICS.railContactSpin * (0.42 + 0.58 * steepness);
        const contactSlip = vTan - railSpinSurface;
        const tangentDelta =
            (-contactSlip * SPIN_PHYSICS.railFriction + state.side * SPIN_PHYSICS.railAngleEffect) *
            steepness *
            speedFactor;
        const speedBoost = running > 0 ? SPIN_PHYSICS.railSpeedEffect : -SPIN_PHYSICS.railSpeedEffect * 1.1;
        const verticalRail = state.vertical * 0.08 * steepness * speedFactor;
        const newTan = vTan + tangentDelta;
        const newNor = vNor * (1 + speedBoost) + verticalRail;

        cueBall.setVelocity(
            tangentX * newTan + normalX * newNor,
            tangentY * newTan + normalY * newNor
        );

        state.side *= SPIN_PHYSICS.railSpinDecay;
        state.vertical *= 0.9;
        state.sliding *= 0.82;
        state.roll = Phaser.Math.Linear(state.roll, SPIN_PHYSICS.naturalRoll + state.side * 0.03, 0.22);
        state.active = Math.abs(state.side) > 0.02 || Math.abs(state.vertical) > 0.02;
    }

    function applyCueSpinPhysics() {
        if (!cueBall || !cueBall.body) return;
        if (cueBall.getData('pocketing')) return;

        const state = ensureCueSpinState();
        if (!state || !state.active) return;

        const vel = cueBall.body.velocity;
        const speed = Math.hypot(vel.x, vel.y);
        if (speed < 0.05) {
            resetCueSpinState();
            return;
        }

        updateCueMotionPhase(state, speed);

        const dirX = vel.x / speed;
        const dirY = vel.y / speed;
        const tangentX = -dirY;
        const tangentY = dirX;
        const slowFactor = Phaser.Math.Clamp(1.18 - speed / 9, 0.16, 1.2);
        const sideAccel =
            state.side *
            SPIN_PHYSICS.swerveCurve *
            (0.22 + state.sliding * 0.78) *
            slowFactor;
        const rollingError = state.roll - SPIN_PHYSICS.naturalRoll;
        state.roll += (state.vertical - state.roll) * SPIN_PHYSICS.rollBlend;
        const verticalAccel =
            rollingError *
            SPIN_PHYSICS.rollingTransfer *
            Math.min(1, speed / 8) *
            (0.45 + state.sliding * 0.55);

        cueBall.setVelocity(
            vel.x + tangentX * sideAccel + dirX * verticalAccel,
            vel.y + tangentY * sideAccel + dirY * verticalAccel
        );
        cueBall.setAngularVelocity((cueBall.body.angularVelocity || 0) * 0.988 + state.side * 0.006);

        state.side *= state.sliding > 0.1 ? SPIN_PHYSICS.swerveDecay : SPIN_PHYSICS.sideDecay;
        state.vertical *= SPIN_PHYSICS.verticalDecay;
        state.sliding *= SPIN_PHYSICS.slideDecay;
        state.active =
            Math.abs(state.side) > 0.02 ||
            Math.abs(state.vertical) > 0.02 ||
            Math.abs(state.roll - SPIN_PHYSICS.naturalRoll) > 0.03;
    }

    function executeShot(d) {
        if (!cueBall || !cueBall.body) {
            console.error('âŒ No cue ball!');
            return;
        }
        // VALIDATE INPUTS
        let angle = d.angle || 0;
        let power = d.power || 0;
        
        // SAFETY CHECK: Validate angle and power
        if (!isFinite(angle) || isNaN(angle)) angle = 0;
        if (!isFinite(power) || isNaN(power)) power = 0;
        
        power = Math.max(0, Math.min(power, 25)); // CLAMP 0-25
        const spin = d.spin || { x: 0, y: 0 };
        
        // CALCULATE VELOCITY
        const sx = (spin.x && isFinite(spin.x)) ? spin.x : 0;
        const sy = (spin.y && isFinite(spin.y)) ? spin.y : 0;
        const perpX = -Math.sin(angle);
        const perpY = Math.cos(angle);
        
        const squirt = sx * SPIN_PHYSICS.squirtAngle * (0.45 + 0.55 * Math.min(1, power / 14));
        const launchAngle = angle + squirt;
        let vx = Math.cos(launchAngle) * power;
        let vy = Math.sin(launchAngle) * power;
        vx += perpX * sx * power * 0.018;
        vy += perpY * sx * power * 0.018;
        
        // CLAMP VELOCITY & VALIDATE
        const mag = Math.hypot(vx, vy);
        if (mag > 40) {
            vx = (vx / mag) * 40;
            vy = (vy / mag) * 40;
        }
        
        // FINAL VALIDATION
        if (!isFinite(vx) || isNaN(vx)) vx = 0;
        if (!isFinite(vy) || isNaN(vy)) vy = 0;
        
        console.log(`SHOT: angle=${(angle * 180 / Math.PI).toFixed(1)} deg, power=${power.toFixed(1)}, v=(${vx.toFixed(2)},${vy.toFixed(2)})`);
        
        // ENSURE BODY IS VALID
        if (!cueBall.body || !cueBall.body.position) {
            console.error('âŒ [executeShot] Body corrupted!');
            return;
        }
        
        // APPLY VELOCITY USING PHASER API (not Matter.Body direct API)
        cueBall.setVelocity(vx, vy);
        cueBall.setAngularVelocity(sx * power * 0.08);
        cueBall.setData('spinState', {
            side: Phaser.Math.Clamp(sx, -1, 1),
            vertical: Phaser.Math.Clamp(sy, -1, 1),
            active: Math.abs(sx) > 0.01 || Math.abs(sy) > 0.01,
            collidedObject: false,
            sliding: Phaser.Math.Clamp(0.4 + Math.abs(sx) * 0.45 + Math.abs(sy) * 0.32 + power / 28, 0, 1.35),
            launched: true,
            roll: Phaser.Math.Clamp(sy * 0.92, -1, 1),
            phase: Math.abs(sy) > 0.22 || Math.abs(sx) > 0.12 ? 'sliding' : 'rolling',
            stunError: sy - SPIN_PHYSICS.naturalRoll
        });
        
        // FORCE VISIBILITY & ENSURE BODY IS VALID AFTER VELOCITY SET
        cueBall.setVisible(true);
        cueBall.setActive(true);
        cueBall.setAlpha(1);
        
        // VALIDATE BODY IS STILL VALID AFTER VELOCITY
        if (!cueBall.body || isNaN(cueBall.body.position.x) || isNaN(cueBall.body.position.y)) {
            console.warn('âš ï¸ [executeShot] Body corrupted after setVelocity! Resetting...');
            cueBall.setPosition(cueBall.x, cueBall.y);
            cueBall.setVelocity(0, 0);
        }
        
        // WATCHDOG: Save state for recovery
        aimState.lastGoodX = cueBall.x;
        aimState.lastGoodY = cueBall.y;
    }

    socket.on('sync-shot', (data) => {
        executeShot({
            angle: data.angle,
            power: data.power,
            spin: data.spin || { x: 0, y: 0 }
        });
    });

    function initPhaser() {
        if (game) {
            game.destroy(true);
            game = null;
        }
        const wrap = document.getElementById('phaser-container-wrapper');
        const ph = document.getElementById('phaser-container');
        const errEl = document.getElementById('phaser-error');
        if (errEl) {
            errEl.textContent = '';
            errEl.style.display = 'none';
        }
        const canvasH = 440;
        if (wrap && ph) {
            wrap.style.minHeight = canvasH + 'px';
            wrap.style.height = canvasH + 'px';
            ph.style.width = '100%';
            ph.style.height = canvasH + 'px';
            ph.style.minHeight = canvasH + 'px';
        }

        try {
            const config = {
                type: Phaser.AUTO,
                parent: 'phaser-container',
                width: TABLE.W,
                height: TABLE.H,
                backgroundColor: '#1a6b3a',
                transparent: false,
                scale: {
                    mode: Phaser.Scale.FIT,
                    autoCenter: Phaser.Scale.CENTER_BOTH,
                    width: TABLE.W,
                    height: TABLE.H
                },
                physics: {
                    default: 'matter',
                    matter: {
                        gravity: { y: 0 },
                        debug: false
                    }
                },
                scene: { create, update }
            };
            game = new Phaser.Game(config);
            game.events.once('ready', () => {
                if (!game) return;
                if (game.canvas) {
                    game.canvas.style.display = 'block';
                    game.canvas.style.margin = '0 auto';
                }
                game.scale.refresh();
                setTimeout(() => game && game.scale.refresh(), 100);
            });
        } catch (e) {
            console.error(e);
            if (errEl) {
                errEl.style.display = 'block';
                errEl.textContent =
                    'Không khởi tạo được Phaser: ' + (e && e.message ? e.message : e);
            }
        }
    }

    function createBall(scene, x, y, num, isCue) {
        const r = SETTINGS.BALL_RADIUS;
        const matterOpts = {
            shape: 'circle',
            restitution: 0.93,
            friction: 0.0038,
            frictionAir: 0.014,
            density: 0.001,
            label: isCue ? 'cue' : 'ball'
        };

        // CREATE CIRCLE AT CORRECT POSITION
        const circle = scene.add.circle(x, y, r, isCue ? 0xffffff : SETTINGS.BALL_COLORS[num] || 0x999999);
        
        // ADD PHYSICS - position already correct, don't call setPosition after
        scene.matter.add.gameObject(circle, matterOpts);
        
        // STORE GOOD POSITION
        aimState.lastGoodX = x;
        aimState.lastGoodY = y;
        
        if (isCue) {
            // CUE BALL: white ball with clear stroke
            circle.setStrokeStyle(3, 0xcccccc, 1);
            circle.setData('isCue', true);
            circle.setData('num', 0);
            circle.setDepth(320);
            attachBallVisuals(scene, circle, { isCue: true });
            cueBall = circle;  // ENSURE cueBall is set
            return circle;
        }

        // OBJECT BALLS: colored with proper styling
        const stripe = num >= 9 && num <= 15 && num !== 8;
        const col = SETTINGS.BALL_COLORS[num];
        
        if (stripe) {
            circle.setFillStyle(0xffffff);
            circle.setStrokeStyle(3, col, 1);
        } else if (num === 8) {
            circle.setFillStyle(0x000000);
            circle.setStrokeStyle(2, 0xfbbf24, 1);
        } else {
            circle.setFillStyle(col);
            circle.setStrokeStyle(1.5, 0xf1f5f9, 0.9);
        }
        
        // NUMBER TEXT with shadow
        const shadowText = scene.add.text(x + 0.7, y + 0.7, String(num), {
            fontSize: num >= 10 ? '11px' : '12px',
            fontFamily: 'Arial Black, sans-serif',
            color: '#00000044',
            fontStyle: 'bold',
            align: 'center'
        }).setOrigin(0.5).setDepth(209);

        const numText = scene.add.text(x, y, String(num), {
            fontSize: num >= 10 ? '11px' : '12px',
            fontFamily: 'Arial Black, sans-serif',
            color: stripe ? '#' + col.toString(16).padStart(6, '0') : (num === 8 ? '#ffff00' : '#0f172a'),
            fontStyle: 'bold',
            align: 'center'
        }).setOrigin(0.5).setDepth(210);
        
        circle.setData('txt', numText);
        circle.setData('shadowTxt', shadowText);
        circle.setData('isCue', false);
        circle.setData('num', num);
        circle.setDepth(200);
        attachBallVisuals(scene, circle, { isCue: false });
        return circle;
    }

    function create() {
        const scene = this;
        let pocketCheckInterval = null;
        let documentMouseMoveHandler = null;
        let documentMouseUpHandler = null;
        console.log('ðŸŽ® [CREATE] Starting game scene initialization...');
        
        try {
            // Step 1: Create table
            console.log('ðŸŽ® [CREATE] Step 1: Creating table...');
            drawTableDecor(scene);
            buildRails(scene);
            buildPocketSensors(scene);
            console.log('âœ… [CREATE] Table created successfully');
        } catch (e) {
            console.error('âŒ [CREATE] Table creation failed:', e);
            scene.add
                .text(400, 200, 'Lỗi tạo bàn - xem Console (F12)', {
                    fontSize: '16px',
                    color: '#fecaca'
                })
                .setOrigin(0.5);
            return;
        }

        try {
            // Step 2: Create aim graphics
            console.log('ðŸŽ® [CREATE] Step 2: Creating aim graphics...');
            aimGraphics = scene.add.graphics().setDepth(12);
            if (!aimGraphics) throw new Error('aimGraphics is null');
            console.log('âœ… [CREATE] Aim graphics created');

            // Step 3: Create colored balls
            console.log('ðŸŽ® [CREATE] Step 3: Creating colored balls...');
            balls = [];
            const foot = TABLE.footSpot;
            const rackPositions = getRackPositions(currentGameMode, foot.x, foot.y);
            console.log(`  Creating ${rackPositions.length} colored balls...`);
            
            rackPositions.forEach((pos, idx) => {
                try {
                    const b = createBall(scene, pos.x, pos.y, pos.number, false);
                    if (!b) {
                        console.warn(`  âš ï¸ Ball ${pos.number} returned null`);
                        return;
                    }
                    if (!b.body) {
                        console.warn(`  âš ï¸ Ball ${pos.number} has no body`);
                        return;
                    }
                    balls.push(b);
                    console.log(`  âœ… Ball ${pos.number} created at (${pos.x}, ${pos.y})`);
                } catch (err) {
                    console.error(`  âŒ Failed to create ball ${pos.number}:`, err.message);
                }
            });
            console.log(`âœ… [CREATE] Created ${balls.length} colored balls`);

            // Step 4: Create cue ball
            console.log('ðŸŽ® [CREATE] Step 4: Creating cue ball...');
            cueBall = createBall(scene, TABLE.cueStart.x, TABLE.cueStart.y, 0, true);
            if (!cueBall) {
                throw new Error('Cue ball creation returned null');
            }
            if (!cueBall.body) {
                throw new Error('Cue ball has no body after creation');
            }
            console.log(`âœ… [CREATE] Cue ball created at (${TABLE.cueStart.x}, ${TABLE.cueStart.y})`);

            // Step 5: Create pool cue
            console.log('ðŸŽ® [CREATE] Step 5: Creating pool cue...');
            poolCue = new PoolCue(scene, selectedCueIndex);
            if (!poolCue) {
                throw new Error('PoolCue creation failed');
            }
            console.log('âœ… [CREATE] Pool cue created');

            pointerState.currentX = cueBall.x + 85;
            pointerState.currentY = cueBall.y;
            updateAimAngleFromPointer();
            console.log(`âœ… [CREATE] Smooth aim initialized`);
        } catch (e) {
            console.error('âŒ [CREATE] Critical initialization error:', e.message);
            scene.add.text(400, 300, `Lỗi: ${e.message}`, {
                fontSize: '14px',
                color: '#fecaca'
            }).setOrigin(0.5);
            return;
        }

        // Setup event listeners
        console.log('ðŸŽ® [CREATE] Step 6: Setting up collision and input handlers...');
        
        scene.events.on('shutdown', () => {
            if (pocketCheckInterval) {
                clearInterval(pocketCheckInterval);
                pocketCheckInterval = null;
            }
            if (documentMouseMoveHandler) {
                document.removeEventListener('mousemove', documentMouseMoveHandler);
                documentMouseMoveHandler = null;
            }
            if (documentMouseUpHandler) {
                document.removeEventListener('mouseup', documentMouseUpHandler);
                document.removeEventListener('pointerup', documentMouseUpHandler);
                documentMouseUpHandler = null;
            }
        });

        scene.events.on('destroy', () => {
            if (pocketCheckInterval) {
                clearInterval(pocketCheckInterval);
                pocketCheckInterval = null;
            }
            if (documentMouseMoveHandler) {
                document.removeEventListener('mousemove', documentMouseMoveHandler);
                documentMouseMoveHandler = null;
            }
            if (documentMouseUpHandler) {
                document.removeEventListener('mouseup', documentMouseUpHandler);
                document.removeEventListener('pointerup', documentMouseUpHandler);
                documentMouseUpHandler = null;
            }
        });

        scene.events.on('preupdate', () => {
            chargingCueAim = pointerState.isDown && aimState.isCharging;
        });

        scene.matter.world.on('collisionstart', (ev) => {
            try {
                if (!ev || !ev.pairs || !Array.isArray(ev.pairs)) return;
                
                ev.pairs.forEach((pair) => {
                    if (!pair) return;
                    
                    try {
                        // CRITICAL: Check if bodyA and bodyB exist before accessing
                        const a = pair.bodyA;
                        const b = pair.bodyB;
                        
                        if (!a || !b) return;

                        if ((a.label === 'cue' && b.label === 'ball') || (a.label === 'ball' && b.label === 'cue')) {
                            handleCueObjectSpin(a.label === 'cue' ? a : b, a.label === 'ball' ? a : b);
                        }

                        if ((a.label === 'cue' || a.label === 'ball') && (b.label === 'cue' || b.label === 'ball')) {
                            resolveThinBallCollision(a, b);
                        }

                        if ((a.label === 'cue' && b.label === 'rail') || (a.label === 'rail' && b.label === 'cue')) {
                            handleCueRailSpin(a.label === 'cue' ? a : b, a.label === 'rail' ? a : b);
                        }
                        
                        // Explicit type check to ensure isSensor is accessible
                        if (!a.hasOwnProperty('isSensor') || !b.hasOwnProperty('isSensor')) return;
                        if (typeof a.isSensor !== 'boolean' || typeof b.isSensor !== 'boolean') return;
                        
                        const pocket = a.isSensor ? a : b.isSensor ? b : null;
                        const ballBody = a.isSensor ? b : b.isSensor ? a : null;
                        
                        if (!pocket || !ballBody) return;
                        
                        const gameObj = ballBody.gameObject;
                        if (!gameObj) return;
                        if (!gameObj.body) return;
                        
                        const go = gameObj;
                        const num = go.getData('num');
                        const isCue = go.getData('isCue') === true || num === 0;

                        if (isCue && cueBall && go === cueBall) {
                            if (Date.now() - lastCueBallPocketMs < 600) return;
                            lastCueBallPocketMs = Date.now();
                        }

                        if (go.active) {
                            beginPocketCapture(go, getNearestPocket(go.x, go.y));
                        }
                    } catch (e) {
                    console.error('[collision] Error processing pair:', e.message);
                    }
                });
            } catch (outerErr) {
                console.error('[collision] Outer error:', outerErr.message);
            }
        });

        // ADDITIONAL POCKET CHECK: Catch balls that get close to pockets even if sensor misses
        pocketCheckInterval = setInterval(() => {
            if (!balls || !Array.isArray(balls) || cueBall === null) return;
            
            const allBalls = cueBall ? [cueBall, ...balls] : balls;
            allBalls.forEach((b) => {
                if (!b || !b.active || !b.body) return;
                const p = getNearestPocket(b.x, b.y);
                if (!p) return;
                if (shouldCapturePocket(b, p)) {
                    const num = b.getData('num');
                    const isCue = b.getData('isCue') === true || num === 0;

                    if (isCue && cueBall === b) {
                        if (Date.now() - lastCueBallPocketMs < 600) return;
                        lastCueBallPocketMs = Date.now();
                    }

                    beginPocketCapture(b, p);
                }
            });
        }, 100);  // Check every 100ms

        // GLOBAL MOUSE TRACKING: Allow aiming outside table bounds
        documentMouseMoveHandler = (e) => {
            if (!cueBall || cueBallRecovering) return;
            if (!myTurn) return;
            if (!areAllBallsStopped(cueBall, balls)) return;
            updatePointerFromClient(scene, e.clientX, e.clientY);
            if (!aimState.isCharging) {
                updateAimAngleFromPointer();
            }
        };
        document.addEventListener('mousemove', documentMouseMoveHandler);

        documentMouseUpHandler = () => {
            if (!pointerState.isDown) return;

            if (!myTurn || !cueBall || !cueBall.body) {
                resetAimState();
                return;
            }
            if (aimState.power < MIN_SHOT_POWER) {
                resetAimState();
                return;
            }
            if (!areAllBallsStopped(cueBall, balls)) {
                resetAimState();
                return;
            }

            const spin = getSpinHud();
            executeShot({
                angle: aimState.angle,
                power: aimState.power,
                spin
            });

            if (isOnline) {
                socket.emit('shot', {
                    roomId: currentRoomId,
                    angle: aimState.angle,
                    power: aimState.power,
                    spin
                });
            }

            resetAimState();
        };
        document.addEventListener('mouseup', documentMouseUpHandler);
        document.addEventListener('pointerup', documentMouseUpHandler);

        // REDESIGNED AIMING SYSTEM
        scene.input.on('pointerdown', (p) => {
            if (!myTurn || !cueBall || !cueBall.body) return;
            if (!areAllBallsStopped(cueBall, balls)) return;
            
            pointerState.isDown = true;
            aimState.isAiming = true;
            aimState.isCharging = true;
            aimState.power = 0;
            pointerState.currentX = p.worldX;
            pointerState.currentY = p.worldY;
            pointerState.insideTable = true;
            aimState.isCharging = false;
            updateAimAngleFromPointer();
            aimState.lockedAngle = aimState.angle;
            aimState.isCharging = true;
            setPowerBar(0);
            console.log('ðŸ‘‡ Aiming started');
        });

        scene.input.on('pointermove', (p) => {
            if (!myTurn || !cueBall) return;
            if (!areAllBallsStopped(cueBall, balls)) {
                resetAimState();
                return;
            }
            
            pointerState.currentX = p.worldX;
            pointerState.currentY = p.worldY;
            pointerState.insideTable = true;
            if (!aimState.isCharging) {
                updateAimAngleFromPointer();
            }
        });

        scene.input.on('pointerup', () => {
            documentMouseUpHandler();
        });
    }

    let updateFrameCount = 0;
    function update() {
        updateFrameCount++;

        if (!aimGraphics) return;
        if (!cueBall) return;

        balls.forEach((b) => {
            if (!b) return;
            try {
                const tx = b.getData('txt');
                const shadowTx = b.getData('shadowTxt');
                if (tx && tx.active) tx.setPosition(b.x, b.y);
                if (shadowTx && shadowTx.active) shadowTx.setPosition(b.x + 0.5, b.y + 0.6);
                syncBallVisuals(b);
            } catch (e) {
                console.error('[update] Error syncing ball:', e.message);
            }
        });

        if (cueBall) {
            const isNaNX = isNaN(cueBall.x);
            const isNaNY = isNaN(cueBall.y);
            const isInvisible = !cueBall.visible || !cueBall.active || cueBall.alpha === 0;
            const bodyBroken = !cueBall.body || !cueBall.body.position || isNaN(cueBall.body.position.x) || isNaN(cueBall.body.position.y);
            const velBroken =
                cueBall.body &&
                (isNaN(cueBall.body.velocity.x) ||
                    isNaN(cueBall.body.velocity.y) ||
                    !isFinite(cueBall.body.velocity.x) ||
                    !isFinite(cueBall.body.velocity.y));

            if (isNaNX || isNaNY || isInvisible || bodyBroken || velBroken) {
                cueBall.setPosition(aimState.lastGoodX, aimState.lastGoodY);
                cueBall.setVelocity(0, 0);
                cueBall.setAngularVelocity(0);
                cueBall.setVisible(true);
                cueBall.setActive(true);
                cueBall.setAlpha(1);

                if (updateFrameCount % 60 === 0) {
                    if (isNaNX || isNaNY) console.warn('Ball position NaN - recovered');
                    if (isInvisible) console.warn('Ball invisible - recovered');
                    if (bodyBroken) console.warn('Body corrupted - recovered');
                }
            } else if (updateFrameCount % 5 === 0) {
                aimState.lastGoodX = cueBall.x;
                aimState.lastGoodY = cueBall.y;
            }

            cueBall.setVisible(true);
            cueBall.setActive(true);
            cueBall.setAlpha(1);
            syncBallVisuals(cueBall);
        }

        aimGraphics.clear();

        const stopped = areAllBallsStopped(cueBall, balls);

        if ((!stopped || !myTurn) && (pointerState.isDown || aimState.isCharging || aimState.power > 0)) {
            resetAimState();
        }

        if (stopped && myTurn && cueBall && !aimState.isCharging) {
            updateAimAngleFromPointer();
        }

        applyCueSpinPhysics();
        updatePocketCaptures(this);

        if (pointerState.isDown && aimState.isCharging && cueBall && isFinite(aimState.angle)) {
            const dx = pointerState.currentX - cueBall.x;
            const dy = pointerState.currentY - cueBall.y;

            if (isFinite(dx) && isFinite(dy)) {
                const dot = dx * Math.cos(aimState.angle) + dy * Math.sin(aimState.angle);
                const rawPull = Math.max(0, -dot);
                const clampedPull = Math.min(rawPull, MAX_PULL_DISTANCE);
                aimState.power = clampedPull * POWER_MUL;

                if (isNaN(aimState.power) || !isFinite(aimState.power)) {
                    aimState.power = 0;
                }
                setPowerBar(Math.min(aimState.power, MAX_POWER));
            }
        }

        if (stopped && myTurn && cueBall && balls && Array.isArray(balls)) {
            const aimDist = 300;
            const aimX = cueBall.x + Math.cos(aimState.angle) * aimDist;
            const aimY = cueBall.y + Math.sin(aimState.angle) * aimDist;
            const prev = computeAimPreview(cueBall.x, cueBall.y, aimX, aimY, balls);
            const guideEnd = prev.ghostBall || prev.hit || { x: aimX, y: aimY };

            aimGraphics.lineStyle(4.5, 0x020617, 0.2);
            drawDashedLine(aimGraphics, cueBall.x, cueBall.y, guideEnd.x, guideEnd.y, AIM_DASH, AIM_GAP);
            aimGraphics.lineStyle(1.7, 0xf5f2df, 0.9);
            drawDashedLine(aimGraphics, cueBall.x, cueBall.y, guideEnd.x, guideEnd.y, AIM_DASH, AIM_GAP);

            if (prev.ghostBall) {
                const markerR = SETTINGS.BALL_RADIUS * 0.66;
                aimGraphics.fillStyle(0xd8b15a, 0.12);
                aimGraphics.fillCircle(prev.ghostBall.x, prev.ghostBall.y, markerR + 2.4);
                aimGraphics.lineStyle(1.35, 0xfff0bc, 0.96);
                aimGraphics.strokeCircle(prev.ghostBall.x, prev.ghostBall.y, markerR);
                aimGraphics.lineStyle(1.15, 0xfff7dd, 0.58);
                aimGraphics.beginPath();
                aimGraphics.moveTo(prev.ghostBall.x - 5.4, prev.ghostBall.y);
                aimGraphics.lineTo(prev.ghostBall.x + 5.4, prev.ghostBall.y);
                aimGraphics.moveTo(prev.ghostBall.x, prev.ghostBall.y - 5.4);
                aimGraphics.lineTo(prev.ghostBall.x, prev.ghostBall.y + 5.4);
                aimGraphics.strokePath();
            }

            if (prev.contactPoint) {
                aimGraphics.fillStyle(0x04131b, 0.32);
                aimGraphics.fillCircle(prev.contactPoint.x, prev.contactPoint.y, 7.4);
                aimGraphics.lineStyle(1.35, 0xffdb7c, 0.96);
                aimGraphics.strokeCircle(prev.contactPoint.x, prev.contactPoint.y, 5.2);
                aimGraphics.fillStyle(0xfff7dc, 0.98);
                aimGraphics.fillCircle(prev.contactPoint.x, prev.contactPoint.y, 1.85);
            }

            if (prev.reflectCue && prev.reflectEnd) {
                aimGraphics.lineStyle(3.4, 0x0b1320, 0.18);
                drawDashedLine(
                    aimGraphics,
                    prev.hit.x,
                    prev.hit.y,
                    prev.reflectEnd.x,
                    prev.reflectEnd.y,
                    6,
                    7
                );
                aimGraphics.lineStyle(1.2, 0x7dd3fc, 0.82);
                drawDashedLine(
                    aimGraphics,
                    prev.hit.x,
                    prev.hit.y,
                    prev.reflectEnd.x,
                    prev.reflectEnd.y,
                    6,
                    7
                );
                aimGraphics.fillStyle(0x7dd3fc, 0.16);
                aimGraphics.fillCircle(prev.reflectEnd.x, prev.reflectEnd.y, 7);
                aimGraphics.lineStyle(1.15, 0xcffafe, 0.94);
                aimGraphics.strokeCircle(prev.reflectEnd.x, prev.reflectEnd.y, 4.4);
                aimGraphics.beginPath();
                aimGraphics.moveTo(prev.reflectEnd.x - 4.6, prev.reflectEnd.y);
                aimGraphics.lineTo(prev.reflectEnd.x + 4.6, prev.reflectEnd.y);
                aimGraphics.moveTo(prev.reflectEnd.x, prev.reflectEnd.y - 4.6);
                aimGraphics.lineTo(prev.reflectEnd.x, prev.reflectEnd.y + 4.6);
                aimGraphics.strokePath();
            }

            if (prev.objectCenter && prev.objectEnd) {
                aimGraphics.lineStyle(3, 0x04131b, 0.16);
                drawDashedLine(
                    aimGraphics,
                    prev.objectCenter.x,
                    prev.objectCenter.y,
                    prev.objectEnd.x,
                    prev.objectEnd.y,
                    5,
                    7
                );
                aimGraphics.lineStyle(1.5, 0x8ef0bf, 0.86);
                drawDashedLine(
                    aimGraphics,
                    prev.objectCenter.x,
                    prev.objectCenter.y,
                    prev.objectEnd.x,
                    prev.objectEnd.y,
                    5,
                    7
                );
                aimGraphics.fillStyle(0x8ef0bf, 0.14);
                aimGraphics.fillCircle(prev.objectEnd.x, prev.objectEnd.y, 7.2);
                aimGraphics.lineStyle(1.2, 0xe7fff1, 0.94);
                aimGraphics.strokeCircle(prev.objectEnd.x, prev.objectEnd.y, 4.8);
                aimGraphics.beginPath();
                aimGraphics.moveTo(prev.objectEnd.x - 4.8, prev.objectEnd.y);
                aimGraphics.lineTo(prev.objectEnd.x + 4.8, prev.objectEnd.y);
                aimGraphics.moveTo(prev.objectEnd.x, prev.objectEnd.y - 4.8);
                aimGraphics.lineTo(prev.objectEnd.x, prev.objectEnd.y + 4.8);
                aimGraphics.strokePath();
            }

            if (pointerState.insideTable && isFinite(pointerState.currentX) && isFinite(pointerState.currentY)) {
                aimGraphics.fillStyle(0xf8e7b0, 0.08);
                aimGraphics.fillCircle(pointerState.currentX, pointerState.currentY, 12);
                aimGraphics.lineStyle(1.2, 0xf8e7b0, 0.92);
                aimGraphics.strokeCircle(pointerState.currentX, pointerState.currentY, 7.6);
                aimGraphics.beginPath();
                aimGraphics.moveTo(pointerState.currentX - 8.5, pointerState.currentY);
                aimGraphics.lineTo(pointerState.currentX - 3.6, pointerState.currentY);
                aimGraphics.moveTo(pointerState.currentX + 3.6, pointerState.currentY);
                aimGraphics.lineTo(pointerState.currentX + 8.5, pointerState.currentY);
                aimGraphics.moveTo(pointerState.currentX, pointerState.currentY - 8.5);
                aimGraphics.lineTo(pointerState.currentX, pointerState.currentY - 3.6);
                aimGraphics.moveTo(pointerState.currentX, pointerState.currentY + 3.6);
                aimGraphics.lineTo(pointerState.currentX, pointerState.currentY + 8.5);
                aimGraphics.strokePath();
            }
        }

        if (poolCue && cueBall && stopped && myTurn) {
            poolCue.setVisible(true);
            poolCue.updatePosition(cueBall, aimState.angle, aimState.power);
        } else if (poolCue) {
            poolCue.setVisible(false);
        }

        const allBalls = [];
        if (cueBall && cueBall.body) allBalls.push(cueBall);
        if (balls && Array.isArray(balls)) {
            balls.forEach((b) => {
                if (b && b.body) allBalls.push(b);
            });
        }

        const matter = this.matter;
        allBalls.forEach((b) => {
            if (!b || !b.body) return;
            const av = Math.abs(b.body.angularVelocity || 0);
            const sp = Math.hypot(b.body.velocity.x, b.body.velocity.y);
            if (sp < 0.08 && av > 0.02) {
                matter.body.setAngularVelocity(b.body, b.body.angularVelocity * 0.985);
            }
        });
    }
});


