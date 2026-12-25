# MELTDOWN 오디오

게임에서 실제로 사용하는 음원과 재생 시점입니다.

## 배경 음악

| 파일 | 장면 |
| --- | --- |
| `bgm-menu.m4a` | 첫 화면·메뉴 |
| `bgm-route.m4a` | 라운드 경로 선택 (기본) |
| `bgm-route-2.m4a` | 라운드 경로 선택 (변주 2) |
| `bgm-run.m4a` | IGNITION 일반전 (기본) |
| `bgm-run-2.m4a` | IGNITION 일반전 (그루브 변주) |
| `bgm-run-3.m4a` | IGNITION 일반전 (후반 긴장 변주) |
| `bgm-breakpoint.m4a` | CRITICAL 강화전 |
| `bgm-shop.m4a` | 연료 보급소 (기본) |
| `bgm-shop-2.m4a` | 연료 보급소 (로파이 재즈·보사) |
| `bgm-shop-3.m4a` | 연료 보급소 (말렛 펑크) |
| `bgm-boss-mute-queen.m4a` | 보스전 — 실드 퀸 |
| `bgm-boss-loop-crusher.m4a` | 보스전 — 루프 크러셔 |
| `bgm-boss-freeze-warden.m4a` | 보스전 — 프리즈 워든 |
| `bgm-boss-drain-lord.m4a` | 보스전 — 드레인 로드 |
| `bgm-boss-mayhem-king.m4a` | 최종 보스전 — 멜트다운 킹 |
| `bgm-boss-null-knight.m4a` | 보스전 — 널 나이트 |
| `bgm-boss-hour-reaper.m4a` | 보스전 — 아워 리퍼 |
| `bgm-boss-gravity-titan.m4a` | 보스전 — 그래비티 타이탄 |
| `bgm-boss-fog-widow.m4a` | 보스전 — 포그 위도우 |
| `bgm-boss-pack-hydra.m4a` | 보스전 — 팩 하이드라 |

모두 기본 격자 88.2 BPM, 32마디, 약 87초이며 `scripts/make_music.py`로 합성합니다. 보스전 10곡은 같은 32마디·87초 루프 길이를 유지한 채 더블타임(체감 176.4 BPM)으로 편곡되어 더 긴박한 리듬과 원자로 경보 연출을 담고 있습니다. 길이와 마디 격자가 같아 장면이 바뀌면 같은 마디에서 자연스럽게 교차 페이드됩니다. 패배하면 테이프가 멈추듯 음악이 느려집니다.

## 효과음

모든 효과음(모노 44.1 kHz 16-bit WAV)은 Gemini가 `scripts/make_sfx.py`로 처음부터 설계·합성했으며, 고정 시드로 결정론적으로 재생성할 수 있습니다. 음정이 있는 효과음은 배경 음악과 같은 D 단조 펜타토닉(D·F·G·A·C) 음계에 맞춰져 있습니다.

- `score-chip.wav`, `score-mult.wav`, `score-xmult.wav` — 연료가 오를 때, 온도가 더해질 때, 온도가 곱해질 때. 연쇄가 길수록 음이 올라갑니다.
- `score-slam.wav`, `score-roll.wav` — 최종 점수 확정과 라운드 점수로 합산될 때
- `fx-*.wav` — 카드 속성과 코어별 고유 발동음(불, 전기, 독, 서리, 금, 공허, 프리즘, 회로, 칼날, 물보라, 단조, 종이)
- `reaction-toxic-blast.wav`, `reaction-acid-current.wav`, `reaction-overcharge.wav`, `reaction-steam-burst.wav`, `reaction-chain-bolt.wav`, `reaction-crystallize.wav` — 6종 원소 반응 폭발음(독성 폭발, 산성 전류, 과충전, 증기 폭발, 연쇄 낙뢰, 결정화)
- `reaction.wav`, `chain-burst.wav`, `critical-sign.wav` — 범용 결정 충돌음(코인 등), 원자로 폭주 대폭발, 6연쇄 이상이 가능한 손패를 뽑았을 때
- `pattern.wav`, `hover.wav` — 패턴 완성, 카드 위에 올렸을 때
- `boss-intro.wav`, `last-hand.wav`, `round-clear.wav`, `tag-gain.wav` — 보스 등장, 마지막 핸드, 라운드 클리어, 건너뛰기 보상
- `deck-setup.wav`, `card-draw.wav`, `card-play.wav`, `card-select.wav` — 덱 준비(리플 셔플), 카드 보충, 제출·버리기, 선택
- `buy.wav`, `pack-open.wav`, `pack-reveal.wav`, `win.wav`, `lose.wav` — 구매, 팩 개봉·공개, 승리, 패배
