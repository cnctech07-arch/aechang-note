# 애창곡 노트

노래방 애창곡을 TJ·금영 번호와 함께 적어 두고, 내 음역에 맞는 키를 추천받는 앱입니다.

- 웹 주소: https://cnctech07-arch.github.io/aechang-note/
- 안드로이드 설치 파일: https://github.com/cnctech07-arch/aechang-note/releases/latest/download/aechang-note.apk

## 기능

- 곡 목록: 제목, 가수, TJ/KY 번호, "편함 / 컨디션 좋으면 / 무리" 표시, 곡별 내 키
- 키 추천: 곡 음역과 내 음역을 비교해 맞는 키를 추천 (한 옥타브 낮춰 부르기 포함)
- 노래하며 재기: 노래방에서 마이크를 켜고 부르면 부른 음역을 잡아 곡 음역과 내 음역에 반영 (소리는 저장하지 않음)
- 추천: 부르고 싶은 곡과 지인 리스트의 곡을 부를 수 있는 정도로 분류
- 지인: 가입한 사람끼리 리스트 보기, 다른 사람이 입력한 곡 가져오기

## 구조

| 위치 | 내용 |
|---|---|
| `www/` | 앱 화면 전체. 이 폴더가 그대로 웹 주소와 APK에 들어갑니다 |
| `www/config.js` | Supabase 주소와 publishable 키 |
| `www/core.js` | 키 추천, 음높이 감지 등 계산 |
| `www/app.js` | 화면과 서버 연결 |
| `supabase/schema.sql` | 서버 표 만들기 (SQL Editor에 한 번 붙여 넣어 실행) |
| `.github/workflows/pages.yml` | main에 올리면 웹 주소로 자동 배포 |
| `.github/workflows/android.yml` | main에 올리면 APK를 만들어 Releases에 올림 |
| `test/core.test.js` | 계산 테스트 (`npm test`) |

## 처음 한 번 해야 하는 설정

1. Supabase > SQL Editor 에서 `supabase/schema.sql` 전체를 붙여 넣고 Run
2. Supabase > Authentication > Sign In / Providers > Email 에서 "Confirm email" 끄기
3. GitHub 저장소 > Settings > Pages > Source 를 "GitHub Actions" 로 선택

## 주의

- `www/config.js` 에는 publishable 키만 넣습니다. secret 키는 절대 넣지 않습니다.
- APK는 테스트용 서명이라, 새 버전을 설치할 때 "앱이 설치되지 않음"이 뜨면 기존 앱을 지우고 설치합니다. 기록은 서버에 있어 사라지지 않습니다.

## 기본 곡 목록 (`www/catalog.js`)

추천 화면에 처음부터 보이는 곡들입니다. 곡별 원키 최고음만 들어 있는 조사값이고, 나무위키 「고음/노래 목록/한국」(3옥타브 문서 포함), 「저음/노래 목록」 문서에서 가져왔습니다 (CC BY-NC-SA 2.0 KR). 비영리 조건이므로 유료·상업 배포 전에는 다른 출처로 바꿔야 합니다. 사용자들이 부른 기록에 같은 곡이 있으면 그 값을 우선합니다.
