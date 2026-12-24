# MELTDOWN 오디오

게임에서 실제로 사용하는 음원과 재생 시점입니다.

## 배경 음악

| 파일 | 장면 |
| --- | --- |
| `bgm-menu.m4a` | 첫 화면·메뉴 |
| `bgm-route.m4a` | 라운드 경로 선택 |
| `bgm-run.m4a` | IGNITION 일반전 |
| `bgm-breakpoint.m4a` | CRITICAL 강화전 |
| `bgm-shop.m4a` | 연료 보급소 |
| `bgm-boss.m4a` | STAGE 1~4 보스전 |
| `bgm-final-boss.m4a` | STAGE 5 최종 보스전 |

모두 88.2 BPM, 32마디, 약 87초이며 `scripts/make_music.py`로 합성합니다. 길이와 빠르기가 같아 장면이 바뀌면 같은 마디에서 교차 페이드됩니다. 패배하면 테이프가 멈추듯 음악이 느려집니다.

## 효과음

`scripts/make_sfx.py`로 합성하며 음악과 같은 음계에 맞춰져 있습니다.

- `score-chip.wav`, `score-mult.wav`, `score-xmult.wav` — POWER, HEAT, MELT이 오를 때. 연쇄가 길수록 음이 올라갑니다.
- `score-slam.wav`, `score-roll.wav` — 최종 점수 확정과 라운드 점수로 합산될 때
- `fx-*.wav` — 카드 속성과 코어별 고유 발동음
- `reaction.wav`, `chain-burst.wav`, `critical-sign.wav` — 원소 반응(연쇄마다 반음씩 상승), 3연쇄 이상 폭주, 5연쇄 이상이 가능한 손패를 뽑았을 때
- `pattern.wav`, `hover.wav` — 패턴 완성, 카드 위에 올렸을 때
- `boss-intro.wav`, `last-hand.wav`, `round-clear.wav`, `tag-gain.wav` — 보스 등장, 마지막 핸드, 라운드 클리어, 건너뛰기 보상
- `deck-setup.mp3`, `card-draw.mp3`, `card-play.mp3` — 덱 준비, 카드 보충, 제출·버리기
- `card-select.m4a`, `buy.m4a`, `uno.m4a`, `pack-open.m4a`, `pack-reveal.m4a`, `win.m4a`, `lose.m4a` — 선택, 구매, 촉매 카드, 팩, 승리, 패배

서비스 워커가 설치 시 모든 파일을 캐시하므로 오프라인에서도 재생됩니다.

## 외부 CC0 효과음

Kenney의 CC0 팩에서 가져와 AAC/M4A로 변환했습니다.

- UI Audio: `card-select.m4a`
- Casino Audio: `buy.m4a`, `pack-open.m4a`, `pack-reveal.m4a`
- Digital Audio: `uno.m4a`
- Music Jingles: `win.m4a`, `lose.m4a`

원본 라이선스와 출처는 `LICENSE-KENNEY.txt`에 기록합니다.
