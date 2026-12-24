# MELTDOWN

네 가지 색의 숫자 카드로 포커 족보를 만들고, 공식 1회성 촉매 카드로 한 수를 뒤집는 오프라인 우선 로그라이크 카드 게임입니다.

현재 코드는 게임 규칙, 5 STAGE·무한 모드, 연료 보급소, 코어 36종, 공식 촉매 카드 8종, 카드 개조·팩, 로그인 기반 클라우드 저장, 랭킹, 평가용 방명록, PWA 오프라인 실행까지 연결되어 있습니다.

## 실행

필수 환경은 Node.js 22.13 이상입니다.

```bash
npm install
npm run dev
```

- 개발 서버: `http://localhost:3000`
- 프로덕션 빌드: `npm run build`
- 전체 자동 테스트: `npm test`
- 정적 검사: `npm run lint`
- DB 마이그레이션 생성: `npm run db:generate`

## 완성된 기능

- 0~9 × 빨강·파랑·초록·노랑의 40장 덱
- 8장 드로우, 최대 5장 제출, 핸드 4회, 버리기 3회
- 하이카드부터 스트레이트 플러시까지 9개 족보
- `(족보 Chips + 실제 기여 카드 Chips) × Mult` 점수 계산
- 0은 10 Chips이며 스트레이트에서는 가장 낮은 수
- Small, Big, Boss로 구성된 5 STAGE
- STAGE 6부터 계속 증가하는 무한 모드
- 원소 반응: 낸 순서로 이웃한 두 원소가 반응하고, 3연쇄부터 추가 배수
- 잔류 원소: 마지막 득점 카드 2장의 원소가 자리에 남아 다음 핸드와 반응
- 오버플로우: 목표를 넘기면 남은 손패가 짝지어 충돌해 코인으로 변환
- 보스 10종 중 5종을 매 런 무작위 순서로 만나고, 다섯을 쓰러뜨리면 승리. 가혹한 보스는 초반 STAGE에 나오지 않음
- 보스 전리품: 쓰러뜨린 보스의 능력을 얻거나 10¢로 교환
- 시작 덱 7종: 덱마다 특성과 페널티가 있고, 클리어하면 다음 덱이 열림. 덱은 뒷면 그림만 다름 (`lib/game/decks.ts`)
- 첫 런 안내: 표준 덱 첫 STAGE는 정해진 손패로 반응 → 잔류·연쇄 → 버리기 → 촉매를 한 라운드에 하나씩 보여줌 (`lib/game/guided.ts`, `lib/ui/guide-cue.ts`)
- 공식 코어 36종, 코어 슬롯 4칸(고철 노심은 5칸)
- POWER·HEAT·MELT의 세 성장 축과 카드별 코어 연쇄 점수 연출
- 덱 카드 제거·복제·색/숫자 변경, 충전·과열·결정·임계 특수효과
- 기본·대형·농축 연료팩과 코어 팩, 강화 팩
- 보상 명세 확인·직접 수령 후 5개 구역으로 나뉜 연료 보급소 진입
- 코어 구매·판매, 연료 보급소 진열 갱신, 패턴 레벨 강화
- 라운드마다 한 번 사용하는 공식 촉매 카드 8종
- Color Call과 긍정·부정 모듈 합계 0 검증
- 촉매 적용 점수 최대 ×2.25 안전 상한
- 로그인 사용자의 런 리비전 저장과 다른 기기 이어하기
- standard/endless 공식 랭킹. 서버가 시드와 행동 기록으로 런을 다시 계산해 점수가 맞을 때만 등록
- 별점이 포함된 평가용 방명록
- IndexedDB 로컬 저장 및 오프라인 전송 대기열
- 홈 화면 설치용 PWA와 서비스 워커

## 코드 구조

```text
app/
  game-app.tsx                 전체 앱과 게임 화면
  components/                  카드, 로비, 라우트, 상점, 랭킹, 방명록 UI
  api/                         클라우드 저장·평가·랭킹 API
  lobby.css                    로비 타이틀 화면 스타일
  globals.css                  공통 디자인과 반응형 스타일

lib/game/                      UI와 분리된 결정론적 게임 엔진
lib/offline/                   IndexedDB 저장과 동기화 대기열
lib/server/                    API 계약, 검증, D1 쿼리

db/schema.ts                   Drizzle DB 스키마
drizzle/0000_color_bust.sql    초기 마이그레이션
public/audio/                  교체할 음악·효과음
public/icons/                  PWA 아이콘
public/og.png                  링크 공유 이미지
tests/                         렌더링·게임 규칙 테스트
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

숫자 카드의 회로 프레임은 `public/art/deck-mayhem-card-frame-v1.png`를 사용하고 숫자·배지는 HTML로 선명하게 겹쳐 표시합니다. 다음 컴포넌트에서 카드 표현을 관리합니다.

- 숫자 카드: `app/components/color-card.tsx`
- 조커 카드: `app/components/joker-card.tsx`
- 로비 메인 연출: `app/components/lobby.tsx`

PWA 아이콘은 `public/icons/`, 링크 공유 이미지는 `public/og.png`를 같은 이름으로 교체합니다.

## 음악과 효과음

배경 음악 7곡은 같은 빠르기·길이·주제 선율로 만들어져 장면이 바뀌어도 같은 마디에서 이어집니다. 메뉴, 경로 선택, 일반전(IGNITION), 강화전(CRITICAL), 상점, 보스, 최종 보스가 각각 다른 곡입니다.

- 음악 다시 만들기: `python3 scripts/make_music.py`
- 효과음 다시 만들기: `python3 scripts/make_sfx.py`

`public/audio/`의 파일을 같은 이름으로 바꾸면 코드 수정 없이 재생됩니다. 전체 목록과 재생 시점은 `public/audio/README.md`를 참고하세요. 음악을 교체할 때 길이를 맞추지 않으면 장면 전환 시 마디가 어긋날 수 있습니다.

## 로그인과 저장

배포 환경에서는 Sign in with ChatGPT가 사용자를 식별합니다. 로그인하지 않아도 게스트로 오프라인 플레이할 수 있습니다.

- 게스트: IndexedDB에 기기 로컬 저장
- 로그인: 로컬 저장 + D1 클라우드 저장
- 네트워크 끊김: 런과 작성 내용을 기기에 저장
- 재연결: 대기 중인 방명록·런 동기화 요청 자동 전송
- 다른 기기 로그인: 서버의 최신 런 불러오기

클라우드 런은 `revision`과 `operationId`로 중복 저장 및 오래된 덮어쓰기를 막습니다.

## 데이터베이스

`.openai/hosting.json`의 D1 binding 이름은 `DB`입니다. 서버는 첫 요청 시 테이블과 실제 조회에 필요한 인덱스를 안전하게 초기화합니다. 저장된 마이그레이션은 `drizzle/0000_color_bust.sql`에 있습니다.

핵심 테이블은 사용자, 런, 처리된 작업, 방명록, 랭킹으로 구성됩니다(기존 호환성을 위해 스키마의 레거시 커뮤니티 테이블은 유지).
