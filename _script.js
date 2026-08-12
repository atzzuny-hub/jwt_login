// // ===== 설정 =====
// const API_BASE = 'https://fbrso.reve-international.com';

// // 컴퓨터 네트워크에서 서버가 요청을 받는 도착 지점(URL 주소)
// const AUTH_ENDPOINTS = {
//     login: '/auth/login',
//     logout: '/auth/logout',
//     refresh: '/auth/token',
// };
// const REFRESH_TOKEN_KEY = 'refreshToken';
// const REFRESH_BEFORE_EXPIRY_MS = 60 * 1000; // 만료 1분 전에 자동 재발급
// const NETWORK_RETRY_MS = 30 * 1000; // 네트워크 오류 시 자동 재발급 재시도 간격

// // ===== 토큰 상태 =====
// // 액세스 토큰은 XSS 노출을 줄이기 위해 메모리에만 보관하고,
// // 새로고침 시에는 리프레시 토큰으로 재발급받는다.
// let accessToken = null;
// let refreshTimerId = null;
// let countdownTimerId = null;
// // 로그아웃 후 뒤늦게 도착한 응답이 세션을 되살리지 못하도록 하는 세대 카운터
// let sessionGeneration = 0;
// // 진행 중인 재발급 요청을 공유해 같은 리프레시 토큰으로 중복 요청하지 않는다
// let refreshInFlight = null;

// function getRefreshToken() {
//     return localStorage.getItem(REFRESH_TOKEN_KEY);
// }

// function saveTokens({ accessToken: newAccess, refreshToken: newRefresh }) {
//     if (newAccess) accessToken = newAccess;
//     if (newRefresh) localStorage.setItem(REFRESH_TOKEN_KEY, newRefresh);
// }

// function clearTokens() {
//     sessionGeneration += 1;
//     accessToken = null;
//     localStorage.removeItem(REFRESH_TOKEN_KEY);
//     clearTimeout(refreshTimerId);
//     clearInterval(countdownTimerId);
// }

// // ===== 유틸 =====
// // 서버 응답에서 토큰 필드를 찾는다. (accessToken / access_token / token 등 변형 대응)
// function extractTokens(data) {
//     const src =
//         data && typeof data === 'object' && data.data && typeof data.data === 'object'
//             ? data.data
//             : data || {};
//     return {
//         accessToken: src.accessToken || src.access_token || src.token || null,
//         refreshToken: src.refreshToken || src.refresh_token || null,
//     };
// }

// // JWT payload를 디코딩한다. (base64url + UTF-8)
// function decodeJwt(token) {
//     try {
//         const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
//         const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
//         return JSON.parse(new TextDecoder().decode(bytes));
//     } catch {
//         return null;
//     }
// }

// async function parseJsonSafe(response) {
//     try {
//         return await response.json();
//     } catch {
//         return null;
//     }
// }

// // HTTP 상태코드를 부착한 에러를 만든다. 호출부가 401(토큰 무효)과
// // 5xx(일시 장애)를 구분할 수 있어야 유효한 토큰을 잘못 파기하지 않는다.
// function apiError(response, body, fallback) {
//     const message =
//         body && typeof body === 'object' && (body.error || body.message)
//             ? body.error || body.message
//             : fallback;
//     const error = new Error(message);
//     error.status = response.status;
//     return error;
// }

// // 세션 자체가 무효라서 토큰을 파기해야 하는 오류인지 판별
// function isAuthError(error) {
//     return error.status === 401 || error.status === 403;
// }

// function humanizeError(error) {
//     return error instanceof TypeError
//         ? '서버에 연결할 수 없습니다. 네트워크를 확인해 주세요.'
//         : error.message;
// }

// // ===== 인증 API =====
// async function login(email, password) {
//     const response = await fetch(API_BASE + AUTH_ENDPOINTS.login, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify({ email, password }),
//     });
//     const body = await parseJsonSafe(response);

//     if (!response.ok) {
//         const fallback =
//             response.status === 401
//                 ? '이메일 또는 비밀번호가 올바르지 않습니다.'
//                 : `로그인에 실패했습니다. (HTTP ${response.status})`;
//         throw apiError(response, body, fallback);
//     }

//     const tokens = extractTokens(body);
//     if (!tokens.accessToken) {
//         throw new Error('서버 응답에서 액세스 토큰을 찾을 수 없습니다.');
//     }
//     saveTokens(tokens);
//     return tokens;
// }

// function refreshTokens() {
//     if (!refreshInFlight) {
//         refreshInFlight = doRefreshTokens().finally(() => {
//             refreshInFlight = null;
//         });
//     }
//     return refreshInFlight;
// }

// async function doRefreshTokens() {
//     const refreshToken = getRefreshToken();
//     if (!refreshToken) {
//         const error = new Error('리프레시 토큰이 없습니다.');
//         error.status = 401;
//         throw error;
//     }

//     const generation = sessionGeneration;
//     const response = await fetch(API_BASE + AUTH_ENDPOINTS.refresh, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify({ refreshToken }),
//     });
//     const body = await parseJsonSafe(response);

//     // 요청 중에 로그아웃 등으로 세션이 종료됐다면 결과를 버린다
//     if (generation !== sessionGeneration) {
//         const error = new Error('세션이 종료되어 재발급 결과를 무시합니다.');
//         error.stale = true;
//         throw error;
//     }

//     if (!response.ok) {
//         throw apiError(response, body, `토큰 재발급에 실패했습니다. (HTTP ${response.status})`);
//     }

//     const tokens = extractTokens(body);
//     if (!tokens.accessToken) {
//         throw new Error('서버 응답에서 액세스 토큰을 찾을 수 없습니다.');
//     }
//     saveTokens(tokens);
//     return tokens;
// }

// async function logout() {
//     const refreshToken = getRefreshToken();
//     if (refreshToken) {
//         // 서버 측 무효화는 최선 노력으로 시도하고, 실패해도 로컬 로그아웃은 진행한다.
//         try {
//             await fetch(API_BASE + AUTH_ENDPOINTS.logout, {
//                 method: 'POST',
//                 headers: { 'Content-Type': 'application/json' },
//                 body: JSON.stringify({ refreshToken }),
//             });
//         } catch (error) {
//             console.warn('로그아웃 API 호출 실패:', error);
//         }
//     }
//     clearTokens();
// }

// // 인증이 필요한 API 호출용 헬퍼.
// // Bearer 토큰을 붙이고, 401이면 토큰을 재발급한 뒤 한 번 재시도한다.
// async function authFetch(path, options = {}) {
//     const request = (token) =>
//         fetch(API_BASE + path, {
//             ...options,
//             headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
//         });

//     let response = await request(accessToken);
//     if (response.status === 401 && getRefreshToken()) {
//         await refreshTokens();
//         response = await request(accessToken);
//     }
//     return response;
// }

// // 다른 스크립트에서도 쓸 수 있게 노출
// window.authFetch = authFetch;

// // ===== UI =====
// const el = {
//     boot: document.getElementById('boot-message'),
//     loginSection: document.getElementById('login-section'),
//     profileSection: document.getElementById('profile-section'),
//     form: document.getElementById('login-form'),
//     email: document.getElementById('email'),
//     password: document.getElementById('password'),
//     loginError: document.getElementById('login-error'),
//     loginButton: document.getElementById('login-button'),
//     profileInfo: document.getElementById('profile-info'),
//     countdown: document.getElementById('token-countdown'),
//     refreshButton: document.getElementById('refresh-button'),
//     logoutButton: document.getElementById('logout-button'),
// };

// function showError(message) {
//     el.loginError.textContent = message;
//     el.loginError.hidden = false;
// }

// function hideError() {
//     el.loginError.hidden = true;
// }

// // 로그인 폼을 표시한다. 토큰 파기는 하지 않으므로
// // 세션을 끝내는 경우에는 endSession()을 사용할 것.
// function showLogin(message) {
//     el.boot.hidden = true;
//     el.profileSection.hidden = true;
//     el.loginSection.hidden = false;
//     el.form.reset();
//     hideError();
//     if (message) showError(message);
// }

// // 토큰을 파기하고 로그인 폼으로 전환한다.
// function endSession(message) {
//     clearTokens();
//     showLogin(message);
// }

// function setLoggingIn(loading) {
//     el.loginButton.disabled = loading;
//     el.loginButton.textContent = loading ? '로그인 중…' : '로그인';
// }

// function setActionsDisabled(disabled) {
//     el.refreshButton.disabled = disabled;
//     el.logoutButton.disabled = disabled;
// }

// const CLAIM_LABELS = {
//     email: '이메일',
//     name: '이름',
//     username: '아이디',
//     sub: '사용자 ID',
//     role: '권한',
//     roles: '권한',
//     auth: '권한',
//     scope: '범위',
// };

// function renderProfile() {
//     const claims = decodeJwt(accessToken) || {};
//     el.profileInfo.innerHTML = '';

//     const rows = [];
//     for (const [key, label] of Object.entries(CLAIM_LABELS)) {
//         if (claims[key] !== undefined && !rows.some(([l]) => l === label)) {
//             rows.push([label, Array.isArray(claims[key]) ? claims[key].join(', ') : String(claims[key])]);
//         }
//     }
//     if (rows.length === 0) {
//         rows.push(['상태', '인증됨 (토큰 발급 완료)']);
//     }
//     if (claims.exp) {
//         rows.push(['토큰 만료', new Date(claims.exp * 1000).toLocaleString('ko-KR')]);
//     }

//     for (const [label, value] of rows) {
//         const row = document.createElement('div');
//         const dt = document.createElement('dt');
//         const dd = document.createElement('dd');
//         dt.textContent = label;
//         dd.textContent = value;
//         row.append(dt, dd);
//         el.profileInfo.appendChild(row);
//     }
// }

// function startCountdown() {
//     clearInterval(countdownTimerId);
//     const claims = decodeJwt(accessToken);
//     if (!claims || !claims.exp) {
//         el.countdown.textContent = '알 수 없음';
//         return;
//     }
//     const update = () => {
//         const remainMs = claims.exp * 1000 - Date.now();
//         if (remainMs <= 0) {
//             clearInterval(countdownTimerId);
//             if (getRefreshToken()) {
//                 // 자동 재발급 타이머가 처리 중이거나 재시도 대기 중
//                 el.countdown.textContent = '만료됨 (재발급 대기 중)';
//             } else {
//                 endSession('세션이 만료되었습니다. 다시 로그인해 주세요.');
//             }
//             return;
//         }
//         const min = Math.floor(remainMs / 60000);
//         const sec = Math.floor((remainMs % 60000) / 1000);
//         el.countdown.textContent = `${min}분 ${String(sec).padStart(2, '0')}초`;
//     };
//     update();
//     countdownTimerId = setInterval(update, 1000);
// }

// // 만료 직전에 자동으로 토큰을 재발급한다.
// function scheduleAutoRefresh() {
//     clearTimeout(refreshTimerId);
//     const claims = decodeJwt(accessToken);
//     if (!claims || !claims.exp || !getRefreshToken()) return;

//     const delay = Math.max(claims.exp * 1000 - Date.now() - REFRESH_BEFORE_EXPIRY_MS, 5000);
//     refreshTimerId = setTimeout(autoRefreshTick, delay);
// }

// async function autoRefreshTick() {
//     try {
//         await refreshTokens();
//         showProfile();
//     } catch (error) {
//         if (error.stale) return; // 로그아웃 등으로 세션이 이미 종료됨
//         if (isAuthError(error)) {
//             endSession('세션이 만료되었습니다. 다시 로그인해 주세요.');
//             return;
//         }
//         // 네트워크/서버 일시 오류: 토큰을 보존한 채 잠시 후 재시도
//         console.warn('자동 토큰 재발급 실패, 재시도 예정:', error);
//         refreshTimerId = setTimeout(autoRefreshTick, NETWORK_RETRY_MS);
//     }
// }

// function showProfile() {
//     el.boot.hidden = true;
//     el.loginSection.hidden = true;
//     el.profileSection.hidden = false;
//     renderProfile();
//     startCountdown();
//     scheduleAutoRefresh();
// }

// // ===== 이벤트 =====
// el.form.addEventListener('submit', async (event) => {
//     console.log('로그인을 클릭했어');
    
//     event.preventDefault();
//     hideError();

//     const email = el.email.value.trim();
//     const password = el.password.value;
//     if (!email || !password) {
//         showError('이메일과 비밀번호를 모두 입력해 주세요.');
//         return;
//     }

//     setLoggingIn(true);
//     try {
//         await login(email, password);
//         el.form.reset(); // 숨겨진 폼에 비밀번호가 남지 않도록 비운다
//         showProfile();
//     } catch (error) {
//         showError(humanizeError(error));
//     } finally {
//         setLoggingIn(false);
//     }
// });

// el.refreshButton.addEventListener('click', async () => {
//     setActionsDisabled(true);
//     try {
//         await refreshTokens();
//         showProfile();
//     } catch (error) {
//         if (error.stale) return;
//         if (isAuthError(error)) {
//             endSession(`토큰 재발급 실패: ${error.message}`);
//             return;
//         }
//         // 네트워크/서버 일시 오류: 토큰과 화면을 유지한다
//         alert(`토큰 재발급 실패: ${humanizeError(error)}`);
//     } finally {
//         setActionsDisabled(false);
//     }
// });

// el.logoutButton.addEventListener('click', async () => {
//     setActionsDisabled(true);
//     try {
//         await logout();
//     } finally {
//         setActionsDisabled(false);
//         showLogin(); // 토큰은 logout() 안에서 이미 파기됨
//     }
// });

// // ===== 초기화: 리프레시 토큰이 있으면 자동 로그인 시도 =====
// (async function init() {
//     if (!getRefreshToken()) {
//         showLogin();
//         return;
//     }
//     try {
//         await refreshTokens();
//         showProfile();
//     } catch (error) {
//         if (error.stale) return;
//         if (isAuthError(error)) {
//             endSession();
//             return;
//         }
//         // 네트워크 오류: 토큰은 보존한 채 로그인 폼을 보여준다 (새로고침하면 재시도)
//         console.warn('자동 로그인 실패:', error);
//         showLogin('네트워크 오류로 자동 로그인하지 못했습니다. 잠시 후 새로고침해 주세요.');
//     }
// })();
