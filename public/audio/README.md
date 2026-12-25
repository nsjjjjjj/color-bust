# MELTDOWN 오디오

게임에서 실제로 사용하는 음원과 재생 시점입니다.

## 배경 음악

| 파일 | 장면 | 편곡 |
| --- | --- | --- |
| `bgm-menu.m4a` | 첫 화면·메뉴 | 유리 종의 도약과 건반의 낮은 응답 |
| `bgm-route.m4a` | 라운드 경로 선택 | 엇박으로 전진하는 짧은 현악 리프 |
| `bgm-route-2.m4a` | 라운드 경로 선택 | 나무 말렛이 오르내리는 경로 변주 |
| `bgm-run.m4a` | IGNITION 일반전 | 같은 음을 두 번 짚고 올라가는 펄스 |
| `bgm-run-2.m4a` | IGNITION 일반전 | 반음으로 맞부딪히는 현과 베이스 |
| `bgm-run-3.m4a` | IGNITION 일반전 | 짧아지는 저음 간격과 리드의 하강 |
| `bgm-breakpoint.m4a` | CRITICAL 강화전 | 네 마디마다 돌아와 점점 길어지는 경보 |
| `bgm-shop.m4a` | 연료 보급소 | 여백이 긴 말렛과 얇은 패드 |
| `bgm-shop-2.m4a` | 연료 보급소 | 엇박 건반과 유리 종의 문답 |
| `bgm-shop-3.m4a` | 연료 보급소 | 짧게 튕기는 현과 느슨한 백비트 |
| `bgm-boss-mute-queen.m4a` | 보스전 — 실드 퀸 | 마디마다 다른 박에서 사라지는 선율 |
| `bgm-boss-loop-crusher.m4a` | 보스전 — 루프 크러셔 | 다시 시작할 때 잘려 나가는 반복구 |
| `bgm-boss-freeze-warden.m4a` | 보스전 — 프리즈 워든 | 길게 얼어붙는 종과 반음 위의 잔향 |
| `bgm-boss-drain-lord.m4a` | 보스전 — 드레인 로드 | 한 마디 안에서 점점 힘이 빠지는 하강음 |
| `bgm-boss-mayhem-king.m4a` | 최종 보스전 — 멜트다운 킹 | 옥타브로 겹친 주제와 쉬지 않는 저음 경보 |
| `bgm-boss-null-knight.m4a` | 보스전 — 널 나이트 | 응답이 끊기는 금속성 저음 |
| `bgm-boss-hour-reaper.m4a` | 보스전 — 아워 리퍼 | 마지막 눈금이 사라지는 시계 |
| `bgm-boss-gravity-titan.m4a` | 보스전 — 그래비티 타이탄 | 높은 음을 한 옥타브 아래로 끌어내리는 강박 |
| `bgm-boss-fog-widow.m4a` | 보스전 — 포그 위도우 | 첫 마디를 절반으로 줄이고 번지는 증기음 |
| `bgm-boss-pack-hydra.m4a` | 보스전 — 팩 하이드라 | 다섯 음씩 음색을 바꾸는 세 갈래 선율 |

20곡 모두 D단조 계열로 88.2 BPM, 32마디입니다. 한 곡은 채널당 3,840,000샘플(약 87.075초)이며 44.1 kHz 스테레오 AAC-LC, 목표 96 kbps로 저장합니다. 잔향과 딜레이는 첫 마디로 이어집니다. 장면 전환 시 같은 마디에서 교차 페이드하고 패배하면 재생 속도가 느려집니다.

보스전은 어두운 저음과 더블타임(체감 176.4 BPM) 드럼을 중심으로 편곡했습니다. 일반전에서는 가이거 계수기 소리와 증기음 사이에 카드 효과음이 들릴 공간을 남겼습니다.

NumPy와 SciPy가 설치된 Python 환경에서 FFmpeg를 경로에 추가하고 프로젝트 루트에서 `python scripts/make_music.py public/audio`를 실행하면 고정 시드로 다시 합성합니다. 뒤에 곡 이름(예: `menu route`)을 붙이면 해당 곡만 생성합니다. `--audit`을 붙이면 기존 파일을 변경하지 않고 측정합니다.

## 효과음

모든 효과음은 `scripts/make_sfx.py`에서 고정 시드로 합성하며, 같은 조건에서 동일한 모노 44.1 kHz 16-bit WAV 파일을 다시 만들 수 있습니다. 음정이 있는 효과음은 배경 음악과 같은 D 단조 펜타토닉(D·F·G·A·C) 음계에 맞췄습니다.

- `score-chip.wav`, `score-mult.wav`, `score-xmult.wav` — 연료가 오를 때, 온도가 더해질 때, 온도가 곱해질 때. 연쇄가 길수록 음이 올라갑니다.
- `score-slam.wav`, `score-roll.wav` — 최종 점수 확정과 라운드 점수로 합산될 때
- `fx-*.wav` — 카드 속성과 코어별 고유 발동음(불, 전기, 독, 서리, 금, 공허, 프리즘, 회로, 칼날, 물보라, 단조, 종이)
- `reaction-toxic-blast.wav`, `reaction-acid-current.wav`, `reaction-overcharge.wav`, `reaction-steam-burst.wav`, `reaction-chain-bolt.wav`, `reaction-crystallize.wav` — 6종 원소 반응 폭발음(독성 폭발, 산성 전류, 과충전, 증기 폭발, 연쇄 낙뢰, 결정화)
- `reaction.wav`, `chain-burst.wav`, `critical-sign.wav` — 범용 결정 충돌음(코인 등), 원자로 폭주 대폭발, 6연쇄 이상이 가능한 손패를 뽑았을 때
- `pattern.wav`, `hover.wav` — 패턴 완성, 카드 위에 올렸을 때
- `boss-intro.wav`, `last-hand.wav`, `round-clear.wav`, `tag-gain.wav` — 보스 등장, 마지막 핸드, 라운드 클리어, 건너뛰기 보상
- `deck-setup.wav`, `card-draw.wav`, `card-play.wav`, `card-select.wav` — 덱 준비(리플 셔플), 카드 보충, 제출·버리기, 선택
- `buy.wav`, `pack-open.wav`, `pack-reveal.wav`, `win.wav`, `lose.wav` — 구매, 팩 개봉·공개, 승리, 패배
