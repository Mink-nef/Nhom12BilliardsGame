const STORAGE_USERS = 'pb_users_v1';
const STORAGE_SESSION = 'pb_session_v1';

async function hashPassword(pw) {
    const enc = new TextEncoder().encode(pw);
    if (crypto?.subtle?.digest) {
        const buf = await crypto.subtle.digest('SHA-256', enc);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 0;
    const s = new TextDecoder().decode(enc) + 'pb_fallback_salt';
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return 'fb_' + Math.abs(h).toString(16) + '_' + s.length;
}

function loadUsers() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_USERS) || '{}');
    } catch {
        return {};
    }
}

function saveUsers(users) {
    localStorage.setItem(STORAGE_USERS, JSON.stringify(users));
}

export async function register(username, password, displayName) {
    const u = (username || '').trim().toLowerCase();
    if (u.length < 3) throw new Error('Tên đăng nhập ít nhất 3 ký tự.');
    if ((password || '').length < 4) throw new Error('Mật khẩu ít nhất 4 ký tự.');
    const users = loadUsers();
    if (users[u]) throw new Error('Tài khoản đã tồn tại.');
    const hash = await hashPassword(password);
    users[u] = { hash, displayName: (displayName || u).trim().slice(0, 20) || u };
    saveUsers(users);
    return users[u].displayName;
}

export async function login(username, password) {
    const u = (username || '').trim().toLowerCase();
    const users = loadUsers();
    const rec = users[u];
    if (!rec) throw new Error('Sai tài khoản hoặc mật khẩu.');
    const hash = await hashPassword(password);
    if (hash !== rec.hash) throw new Error('Sai tài khoản hoặc mật khẩu.');
    sessionStorage.setItem(STORAGE_SESSION, JSON.stringify({ user: u, displayName: rec.displayName }));
    return rec.displayName;
}

export function logout() {
    sessionStorage.removeItem(STORAGE_SESSION);
}

export function getSession() {
    try {
        return JSON.parse(sessionStorage.getItem(STORAGE_SESSION) || 'null');
    } catch {
        return null;
    }
}

export function getDisplayName() {
    const s = getSession();
    return s ? s.displayName : '';
}

export function isLoggedIn() {
    return !!getSession();
}
