// http 에서 API호출이 가능. 로컬서버로 열어서 확인하기
// python3 -m http.server 8765 -d /Users/zzuny/claude_test/workspace/jwt_login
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
const loginButton = document.getElementById('login-button')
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

    // 요청을 보내기 직전에 잠금 → 응답이 오기 전 연타해도 요청이 또 안 나감
    loginButton.disabled = true

    try {
        // 이메일/비밀번호를 JSON으로 담아 POST
        const response = await fetch(API_BASE + AUTH_ENDPOINTS.login, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },  // "body는 JSON 형식이야"
            body: JSON.stringify({ email, password }),
        });

        console.log(response);  // 봉투: status, ok 등 겉면 정보

        // fetch는 401(인증 실패)이어도 에러를 던지지 않는다 → response.ok로 직접 확인
        if (!response.ok) {
            // 401 = "이메일/비번이 틀렸다"는 서버의 명확한 답
            // 그 외(500 등) = 사용자 잘못이 아닌 서버 문제 → 메시지를 구분
            if (response.status === 401) {
                errorBox.textContent = '이메일 또는 비밀번호가 올바르지 않습니다.'
            } else {
                errorBox.textContent = '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.'
            }
            errorBox.hidden = false
            return  // 실패면 여기서 콜백 종료 — 성공 코드로 못 내려가게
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
        // document.getElementById('profile-info').innerHTML = `
        //     <div><dt>이름</dt><dd>${data.name}</dd></div>
        //     <div><dt>이메일</dt><dd>${data.email}</dd></div>
        //     <div><dt>권한</dt><dd>${data.auth}</dd></div>
        // `

        // 뼈대: 전부 내가 쓴 고정 HTML — 데이터가 안 섞여 있으니 innerHTML 사용해도 안전
        const profileInfo = document.getElementById('profile-info')
        profileInfo.innerHTML = `
            <div><dt>이름</dt><dd data-field="name"></dd></div>
            <div><dt>이메일</dt><dd data-field="email"></dd></div>
            <div><dt>권한</dt><dd data-field="auth"></dd></div>
        `

        // 값: textContent는 HTML로 해석하지 않는다 → 무슨 문자열이 와도 글자로만 보임
        profileInfo.querySelector('[data-field="name"]').textContent = data.name
        profileInfo.querySelector('[data-field="email"]').textContent = data.email
        profileInfo.querySelector('[data-field="auth"]').textContent = data.auth

    } catch (err) {
        // 여기 도달 = 서버에 도달 못 함 (네트워크 에러)
        console.log('로그인 요청 실패(네트워크):', err)
        errorBox.textContent = '서버와 연결할 수 없습니다. 인터넷 연결을 확인해주세요.'
        errorBox.hidden = false
    } finally {
        // 요청이 끝나면 잠금 해제 → 연타 가능
        loginButton.disabled = false
    }   
})
    

// ===== 5. 로그아웃 =====
// 토큰을 비우고(= 로그아웃 상태) 화면을 로그인 폼으로 되돌린다
const handleLogout = async() => {

    // // 1) 서버에 알리기 — 반드시 토큰을 비우기 "전"에! (비운 뒤엔 Bearer null이 나감)
    // const response = await fetch(API_BASE + AUTH_ENDPOINTS.logout, {
    //     method:"POST",
    //     headers: {
    //         'Content-Type': 'application/json',
    //         'Authorization': `Bearer ${accessToken}`,
    //     },
    //     body: JSON.stringify({ refreshToken }),
    // })

    // console.log('로그아웃 응답:', response.status)

    // // 2) 로컬 로그아웃
    // accessToken = null
    // refreshToken = null

    //***** try  catch 문으로 고치기 
    try{
        await fetch(API_BASE + AUTH_ENDPOINTS.logout, {
            method:"POST",
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ refreshToken }),
        })  
    }catch(err){
        console.log('로그아웃 요청 실패:', err)
    }finally{
        accessToken = null
        refreshToken = null
    }   

    // 3) 화면 되돌리기: 성공 화면을 숨기고 로그인 폼을 보인다
    document.getElementById('profile-section').hidden = true
    document.getElementById('login-section').hidden = false
}

logout.addEventListener('click', handleLogout)

// ===== 6. 토큰 재발급 =====
// refreshToken을 내밀고 새 accessToken을 받는다 (재로그인 없이 로그인 유지)
const handleRefresh = async () => {
    try {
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
    } catch (err) {
        // 여기 도달 = 서버에 도달 못 함 (네트워크 에러)
        // 토큰이 무효라는 증거가 아니므로 로그아웃하지 않고 세션 유지
        console.log('재발급 요청 실패(네트워크):', err)
    }
}


refreshButton.addEventListener('click', handleRefresh)



// 7단계. JWT 디코딩 — 토큰 안을 들여다보기 (_script.js:56 decodeJwt)
// JWT의 payload는 base64url로 인코딩된 JSON이라 브라우저에서 직접 열어볼 수 있어요. 이걸 배우면 프로필 정보를 로그인 응답이 아니라 토큰 자체의 클레임(name, auth, exp...)에서 꺼내게 되고, 무엇보다 exp(만료 시각)를 얻게 됩니다 — 이후 모든 단계가 이 exp 위에 서 있어서 순서상 이게 먼저예요.

// 8단계. 만료 카운트다운 (_script.js:294 startCountdown)
// exp와 setInterval로 "액세스 토큰 만료까지 4분 32초"를 1초마다 갱신. HTML에 이미 자리가 있죠 — index.html:175의 token-countdown이 지금 -인 채로 기다리고 있습니다. setInterval/clearInterval 쌍 관리(로그아웃 시 타이머 해제)가 학습 포인트.

// 9단계. 자동 재발급 타이머 (_script.js:322 scheduleAutoRefresh)
// 지금은 재발급 버튼을 손으로 누르지만, 실전에서는 만료 1분 전에 setTimeout으로 자동 재발급합니다. 여러분이 handleRefresh에서 배운 원칙이 여기서 진가를 발휘해요 — 참고 버전은 네트워크 에러면 30초 후 재시도를 예약하고(제가 예고했던 NETWORK_RETRY_MS), 401일 때만 세션을 끝냅니다.

// 10단계. 새로고침해도 로그인 유지 (_script.js:411 init)
// 여러분 코드의 주석("변수 보관은 새로고침하면 사라진다 → 나중에 해결 예정")이 바로 이 단계예요. refreshToken만 localStorage에 저장하고, 페이지 로드 시 그걸로 재발급을 시도해 자동 로그인합니다. accessToken은 계속 메모리에만 두는 게 포인트(XSS 노출 최소화 — 3번에서 배운 그 이유). index.html:150에 주석 처리된 boot-message("세션 확인 중…")도 이때 살립니다.

// 11단계. authFetch 헬퍼 — 진짜 실전 패턴 (_script.js:185)
// 보호된 API를 호출할 때마다 Bearer 헤더를 붙이고, 401이 오면 재발급 후 딱 한 번 재시도하는 래퍼. JWT 인증 클라이언트의 최종 형태이자, 이 프로젝트 전체가 향하고 있는 목적지입니다.

// 12단계 (심화). 경쟁 상태 방어 (_script.js:122~152)

// refreshInFlight: 재발급이 진행 중일 때 또 요청이 오면 새로 보내지 않고 진행 중인 Promise를 공유 (재발급 버튼 연타 + 자동 타이머가 겹치는 경우)
// sessionGeneration: 재발급 요청이 날아가 있는 사이에 로그아웃하면, 뒤늦게 도착한 응답이 죽은 세션을 되살리지 못하게 세대 번호로 무효화
