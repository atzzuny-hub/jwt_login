// http 에서 API호출이 가능. 로컬서버로 열어서 확인하기
// python3 -m http.server 8765 -d /Users/wonjoo/reve/jwt_login
// http://localhost:8765 



// ============================================
// JWT 로그인 학습 프로젝트
// 흐름: 로그인 → 토큰 보관 → 화면 전환 → 로그아웃
// ============================================

// ===== 1. 설정 =====

// API 서버 주소
const API_BASE = 'https://fbrso.reve-international.com';

// 엔드포인트: 서버가 요청을 받는 도착 지점(URL 경로)
const AUTH_ENDPOINTS = {
    login: '/auth/login',     // 로그인 (이메일/비번 → 토큰)
    logout: '/auth/logout',   // 로그아웃
    refresh: '/auth/token',   // 액세스 토큰 재발급
};

// ===== 2. 자주 쓰는 요소들 (로드 시점에 한 번만 찾아둔다) =====
const form = document.getElementById('login-form')
const errorBox = document.getElementById('login-error')
const logout = document.getElementById('logout-button')
const refreshButton = document.getElementById('refresh-button')

// ===== 3. 토큰 보관함 =====
// 여러 함수(로그인/로그아웃/재발급)가 공유해야 하므로 콜백 바깥에 선언.
// 변수(메모리) 보관은 새로고침하면 사라진다
// → "새로고침해도 로그인 유지"는 나중에 refreshToken 재발급으로 해결 예정
let accessToken = null
let refreshToken = null

// ===== 4. 로그인 =====
// submit 이벤트에 콜백을 "등록" (실행은 로그인 버튼을 누를 때마다)
form.addEventListener('submit', async (event) => {
    // 기본 동작(페이지 새로고침하며 폼 전송)을 막는다
    event.preventDefault()

    // 재시도할 때를 대비해 이전 에러 메시지는 숨기고 시작
    errorBox.hidden = true

    // 제출한 "이 순간"의 입력값을 읽는다 (로드 시점에 읽으면 빈 문자열)
    const email = document.getElementById('email').value
    const password = document.getElementById('password').value

    // 이메일/비밀번호를 JSON으로 담아 POST
    const response = await fetch(API_BASE + AUTH_ENDPOINTS.login, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },  // "body는 JSON 형식이야"
        body: JSON.stringify({ email, password }),
    });

    console.log(response);  // 봉투: status, ok 등 겉면 정보

    // fetch는 401(인증 실패)이어도 에러를 던지지 않는다 → response.ok로 직접 확인
    if (!response.ok) {
        errorBox.textContent = '이메일 또는 비밀번호가 올바르지 않습니다.'
        errorBox.hidden = false
        return  // 실패면 여기서 콜백 종료
    }

    // ----- 여기부터는 로그인 성공 구간 -----

    // 봉투 열기: body를 끝까지 읽고 JSON → JS 객체로 변환
    const data = await response.json()
    console.log(data);
    // data 예시: { accessToken, refreshToken, name, email, auth, tmzn, utc, webClientIds }

    // 1) 받은 토큰을 보관 → 이 순간부터 "로그인 상태"
    accessToken = data.accessToken
    refreshToken = data.refreshToken

    // 2) 화면 전환: 로그인 폼을 숨기고 성공 화면을 보인다
    document.getElementById('login-section').hidden = true
    document.getElementById('profile-section').hidden = false

    // 3) 프로필 정보 채우기
    document.getElementById('profile-info').innerHTML = `
        <div><dt>이름</dt><dd>${data.name}</dd></div>
        <div><dt>이메일</dt><dd>${data.email}</dd></div>
        <div><dt>권한</dt><dd>${data.auth}</dd></div>
    `
})

// ===== 5. 로그아웃 =====
// 토큰을 비우고(= 로그아웃 상태) 화면을 로그인 폼으로 되돌린다
// TODO: 서버에 로그아웃 알리기 (Authorization 헤더 — 다음 단계)
const handleLogout = async() => {

    // 1) 서버에 알리기 — 반드시 토큰을 비우기 "전"에! (비운 뒤엔 Bearer null이 나감)
    const response = await fetch(API_BASE + AUTH_ENDPOINTS.logout, {
        method:"POST",
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ refreshToken }),
    })

    console.log('로그아웃 응답:', response.status)

    // 2) 로컬 로그아웃
    accessToken = null
    refreshToken = null

    // 3) 화면 되돌리기: 성공 화면을 숨기고 로그인 폼을 보인다
    document.getElementById('profile-section').hidden = true
    document.getElementById('login-section').hidden = false
}

logout.addEventListener('click', handleLogout)

// ===== 6. 토큰 재발급 =====
// refreshToken을 내밀고 새 accessToken을 받는다 (재로그인 없이 로그인 유지)
const handleRefresh = async () => {
    const response = await fetch(API_BASE + AUTH_ENDPOINTS.refresh, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
    })
    console.log('재발급 응답:', response.status)

    // 재발급 실패 = refreshToken마저 만료/무효 → 재로그인밖에 답이 없다
    if (!response.ok) {
        handleLogout()
        return
    }

    const data = await response.json()
    console.log(data)

    // 새 토큰으로 교체 — 보관함을 let으로 선언한 이유가 바로 이 재할당
    accessToken = data.accessToken
    if (data.refreshToken) {
        refreshToken = data.refreshToken  // 서버가 refreshToken도 새로 주면(로테이션) 같이 교체
    }
}

refreshButton.addEventListener('click', handleRefresh)