# MELTDOWN

네 가지 색의 숫자 카드로 패턴을 만들고, 한 번 쓰면 사라지는 촉매로 한 수를 뒤집는 오프라인 우선 로그라이크 카드 게임입니다.

현재 코드는 게임 규칙, 5 STAGE·무한 모드, 연료 보급소, 코어 53종, 촉매 20종, 카드 개조·팩, 컬렉션, 로그인 기반 클라우드 저장, 랭킹까지 연결되어 있습니다.

## 실행 및 빌드

필수 환경은 Node.js 22.13 이상입니다. React 19 + Vite 정적 빌드(`dist-vercel`)와 단일 Vercel 함수(`api/index.mjs`)로 동작합니다.

```bash
npm install
npm run dev
```

- 개발 서버: `npm run dev` (`http://localhost:5173`, `/api/*` 요청도 `lib/server/vercel.ts`로 바로 연결)
- 프로덕션 빌드: `npm run build` (`npm run build:vercel`과 동일, API 번들 `server-dist/api.mjs` + 정적 산출물 `dist-vercel` 생성)
- 빌드 미리보기: `npm run preview` (`dist-vercel`과 `/api/*`를 함께 서빙)
- 실제 DB 환경으로 로컬 실행: `npm run build && npx vercel env run -- npm run preview`
- 전체 자동 테스트: `npm test`
- 타입 검사: `npm run typecheck`
- 정적 검사: `npm run lint`
- DB 마이그레이션 적용: `npm run db:migrate`

## 완성된 기능

- 0~9 × 빨강·파랑·초록·노랑의 40장 덱
- 8장 드로우, 최대 5장으로 점화, 라운드마다 점화 4회·배출 3회
- 단핵부터 동색 직렬까지 9개 패턴
- `출력 = 연료 × 온도`. 패턴의 기본 연료에 연소한 카드의 연료를 더함
- 0은 연료 10이며 직렬에서는 가장 낮은 수
- 예열·승압·임계·보스 4라운드로 구성된 5 STAGE
- STAGE 6부터 계속 증가하는 무한 모드
- 원소 반응 6종: 득점하는 카드끼리만 낸 순서로 이웃한 두 원소가 반응하고, 반응마다 고유한 특성이 있음(다시 연소, 독, 카드 추가, 연쇄 2회, 배출 회복, 원소 굳음). 3·5·7연쇄마다 온도 배율 추가
- 잔류 원소: 마지막으로 연소한 카드 2장의 원소가 자리에 남아 다음 점화와 반응
- 오버플로우: 목표를 넘기면 남은 손패가 짝지어 충돌해 코인으로 변환
- 보스 10종 중 5종을 매 런 무작위 순서로 만나고, 다섯을 쓰러뜨리면 승리. 가혹한 보스는 초반 STAGE에 나오지 않음
- 보스 전리품: 쓰러뜨린 보스의 능력을 얻거나 10¢로 교환. 가장 최근 2개만 효과가 남음
- 시작 덱 7종: 덱마다 특성과 페널티가 있고, 클리어하면 다음 덱이 열림. 덱은 뒷면 그림만 다름 (`lib/game/decks.ts`)
- 위험 단계 1~5: 깬 덱을 시작 코인 절반, 목표 증가, 배출 감소 등을 하나씩 더해 다시 도전
- 등급: 일반·희귀·에픽·전설. 좋은 카드일수록 덜 나오고 비쌈 (`lib/game/constants.ts`)
- 첫 런 안내: 표준 덱 첫 STAGE는 정해진 손패로 반응 → 잔류·연쇄 → 배출 → 촉매를 한 라운드에 하나씩 보여줌 (`lib/game/guided.ts`, `lib/ui/guide-cue.ts`)
- 공식 코어 53종, 코어 슬롯 4칸(고철 노심은 5칸)
- 연료·온도·온도 배율의 세 성장 축과 카드별 코어 연쇄 연출
- 덱 카드 제거·복제·색/숫자 변경, 충전·과열·결정·임계 특수효과
- 카드팩 8종: 기본·대형·농축 연료팩, 코어 팩, 강화 팩, 패턴 팩, 대형 패턴 팩, 촉매 팩
- 노심 설비 8종: 스테이지마다 하나씩 나오는 영구 강화 (`lib/game/vouchers.ts`)
- 보상 명세 확인·직접 수령 후 연료 보급소 진입. 재보급은 진열대와 팩을 새로 깔고, 빈 설비 칸은 가끔 채운다(안 산 설비는 그대로)
- 코어 구매·판매, 연료 보급소 진열 갱신, 패턴 레벨 강화
- 한 번 쓰면 사라지는 촉매 20종: 카드 더 뽑기, 다음 점화 강화, 원소 바꾸기, 복제, 카드에 바르는 코팅 10종 등 (`lib/game/catalysts.ts`, `lib/game/coatings.ts`)
- 로그인 사용자의 런 리비전 저장과 다른 기기 이어하기
- standard/endless 공식 랭킹. 서버가 시드와 행동 기록으로 런을 다시 계산해 출력이 맞을 때만 등록
- 보유한 코어·촉매·코팅·설비·전리품을 모아 보는 컬렉션
- IndexedDB 로컬 저장 및 오프라인 전송 대기열
- 홈 화면 설치용 웹 매니페스트 (`public/manifest.webmanifest`)

## 코드 구조

```text
pages-site/
  index.html                   HTML 셸과 공유 메타 태그
  main.tsx                     React 진입점
app/
  game-app.tsx                 전체 앱과 게임 화면
  components/                  카드, 로비, 라우트, 상점, 랭킹, 컬렉션 UI
  lobby.css                    로비 타이틀 화면 스타일
  globals.css                  공통 디자인과 반응형 스타일

lib/game/                      UI와 분리된 결정론적 게임 엔진
lib/offline/                   IndexedDB 저장과 동기화 대기열
lib/server/                    로그인·클라우드 저장·랭킹 서버
api/index.mjs                  Vercel이 모든 /api 요청에 실행하는 입구
vite.config.ts                 Vite 정적 빌드 및 로컬 /api 미들웨어 설정

supabase/migrations/           DB 표 정의
public/audio/                  교체할 음악·효과음
public/icons/                  PWA 아이콘
public/og.png                  링크 공유 이미지
tests/                         HTML·오디오·게임 규칙 테스트
```

게임 규칙을 바꾸면 `lib/game/constants.ts`의 `RULESET_VERSION`을 올립니다. 이전 규칙으로 시작한 런은 계속할 수 있지만 랭킹에는 오르지 않습니다. 밸런스는 `npx tsx scripts/balance-sim.ts`로 확인합니다.

게임 규칙은 `lib/game`의 순수 TypeScript 함수로 분리되어 있습니다. UI에서 계산한 결과와 저장·검증할 결과가 어긋나지 않도록 카드 드로우도 시드 기반으로 결정됩니다.

## 디자인 교체

전체 색상은 `app/globals.css` 상단의 CSS 변수로 관리합니다.

화면 전체 글꼴은 OFL-1.1 라이선스의 한글 픽셀 글꼴 Galmuri11을 로컬 파일로 포함해 사용하므로, 온라인과 오프라인에서 같은 도트 타이포그래피가 유지됩니다.

```css
:root {
  --red: #ff4f3a;
  --blue: #4388ff;
  --green: #3fd27b;
  --yellow: #ffd447;
}
```

숫자 카드는 원소가 든 연료 캡슐입니다. 캡슐(`public/art/cards`)과 숫자를 따로 그려 코팅 위에 숫자가 오며, 강화는 뚜껑 색으로 보입니다. 그림은 `scripts/capsule-art/make.py`가 만듭니다. 다음 컴포넌트에서 카드 표현을 관리합니다.

- 숫자 카드: `app/components/color-card.tsx`
- 조커 카드: `app/components/joker-card.tsx`
- 로비 메인 연출: `app/components/lobby.tsx`

PWA 아이콘은 `public/icons/`, 링크 공유 이미지는 `public/og.png`를 같은 이름으로 교체합니다.

## 음악과 효과음

배경 음악 20곡은 같은 빠르기·길이로 만들어져 장면이 바뀌어도 같은 마디에서 이어집니다. 메뉴, 경로 선택, 일반전(IGNITION), 강화전(CRITICAL), 상점과 보스 열이 각각 다른 곡입니다.

음악과 효과음은 실제 악기와 물건을 녹음한 CC0 음원으로 만들었습니다. 출처는 `public/audio/SOURCES.md`에 있습니다.

`public/audio/`의 파일을 같은 이름으로 바꾸면 코드 수정 없이 재생됩니다. 전체 목록과 재생 시점은 `public/audio/README.md`를 참고하세요. 음악을 교체할 때 길이를 맞추지 않으면 장면 전환 시 마디가 어긋날 수 있습니다.

## 로그인과 저장

로그인은 Supabase Auth를 쓰고, 플레이어는 닉네임과 비밀번호만 입력합니다. 이메일은 받지 않으므로 비밀번호를 되찾을 수 없습니다. 로그인하지 않아도 게스트로 플레이할 수 있습니다.

- 게스트: IndexedDB에 기기 로컬 저장
- 로그인: 로컬 저장 + 계정 저장. 열린 덱도 함께 저장
- 네트워크 끊김: 런을 기기에 두었다가 연결되면 전송
- 다른 기기 로그인: 계정의 런을 이어서 진행. 두 기기의 런이 서로 다르면 플레이어가 고름

로그인 토큰은 화면의 스크립트가 읽을 수 없는 쿠키에만 둡니다. 저장은 `revision`과 `operationId`로 중복과 오래된 덮어쓰기를 막습니다.

## 호스팅과 데이터베이스

프런트엔드 정적 파일(`dist-vercel`)과 서버리스 API(`api/index.mjs`)는 Vercel에 함께 배포되며, 데이터베이스와 인증은 Supabase(Postgres + Auth)를 사용합니다.

서버(`lib/server`)와 마이그레이션 스크립트(`scripts/migrate.mjs`)가 읽는 환경 변수 이름은 다음과 같습니다. 실제 값은 Vercel 환경 변수에만 두고 저장소나 파일에는 기록하지 않습니다.

- `POSTGRES_URL` — API 서버의 Postgres 연결 주소
- `POSTGRES_URL_NON_POOLING` — `npm run db:migrate` 실행 시 사용하는 직접 연결 주소
- `SUPABASE_URL` — Supabase 프로젝트 주소
- `SUPABASE_ANON_KEY` — Supabase Auth 공개 키
- `SUPABASE_SERVICE_ROLE_KEY` — 회원가입 처리에 사용하는 서버 전용 키

로컬에서 DB 스키마를 반영할 때는 `npm run db:migrate`를 실행합니다(`vercel env run`이 실행 중에만 환경 변수를 주입합니다).

표는 `game` 스키마에 있으며 Supabase 공개 API로는 열리지 않습니다. 브라우저는 `/api`만 부르고, DB에는 서버만 접속합니다.
