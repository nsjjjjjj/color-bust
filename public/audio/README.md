# MELTDOWN 오디오

게임에서 실제로 사용하는 음원과 재생 시점입니다.

## 배경 음악

| 파일 | 장면 | 편곡 |
| --- | --- | --- |
| `bgm-menu.m4a` | 첫 화면·메뉴 | 업라이트의 열린 5도를 클라리넷이 받고, 바순이 낮은 음역으로 내려간 뒤 스트럼스틱이 첫 동기를 되짚는다. |
| `bgm-route.m4a` | 라운드 경로 선택 | 스트럼스틱 당김음과 짧은 피치카토가 다음 경로를 가볍게 짚는다. |
| `bgm-route-2.m4a` | 라운드 경로 선택 | 길게 부는 클라리넷과 활로 켜는 바이올린이 길을 열고 바순이 다음 갈림길을 짚는다. |
| `bgm-run.m4a` | IGNITION 일반전 | 스트럼스틱과 중음 피아노가 선율을 주고받고, 클라리넷이 짧게 치고 들어오면 바순으로 가라앉는다. |
| `bgm-run-2.m4a` | IGNITION 일반전 | 바순과 스트럼스틱 아래 첼로의 짧은 활이 박자를 재촉한다. |
| `bgm-run-3.m4a` | IGNITION 일반전 | 첼로가 박자를 잘게 쪼개고 피아노가 숨을 돌릴 때 낮은 호른이 답한다. |
| `bgm-breakpoint.m4a` | CRITICAL 강화전 | 낮은 호른이 바이올린과 피아노로 넘어가며 경보 직전의 긴장을 끌어올린다. |
| `bgm-shop.m4a` | 연료 보급소 | 클라리넷과 손으로 뜯은 스트럼스틱, 더블베이스가 느슨하게 스윙한다. |
| `bgm-shop-2.m4a` | 연료 보급소 | 더블베이스의 느긋한 걸음 위에 바이올린이 긴 활을 얹는다. 바순과 호른이 선율을 주고받는 작은 실내악이다. |
| `bgm-shop-3.m4a` | 연료 보급소 | 업라이트 왼손이 저음과 화음을 번갈아 치고 오른손이 박자를 앞지르는 스트라이드 독주. |
| `bgm-boss-mute-queen.m4a` | 보스전 — 실드 퀸 | 클라리넷과 바순의 문장이 끊기고 짝수 마디에서 활 소리가 일찍 사라진다. |
| `bgm-boss-loop-crusher.m4a` | 보스전 — 루프 크러셔 | 피치카토와 피아노가 앞의 동기를 다시 꺼낼 때마다 첼로의 강세가 바뀐다. |
| `bgm-boss-freeze-warden.m4a` | 보스전 — 프리즈 워든 | 첼로가 두 음씩 끊어 가는 사이 호른이 긴 음을 밀어 올리고 바이올린을 거쳐 다시 낮게 돌아온다. |
| `bgm-boss-drain-lord.m4a` | 보스전 — 드레인 로드 | 내려오는 첼로와 바순이 마디 뒤쪽의 힘을 빼앗는다. |
| `bgm-boss-mayhem-king.m4a` | 최종 보스전 — 멜트다운 킹 | 호른, 피아노, 겹친 현악, 팀파니와 모루가 마지막 악절에 모인다. |
| `bgm-boss-null-knight.m4a` | 보스전 — 널 나이트 | 호른과 저음 피아노, 일정한 두 음역을 오가는 첼로가 반응 없이 전진한다. |
| `bgm-boss-hour-reaper.m4a` | 보스전 — 아워 리퍼 | 피아노와 바이올린 뒤에서 첼로가 마디마다 남은 시간을 잠식한다. |
| `bgm-boss-gravity-titan.m4a` | 보스전 — 그래비티 타이탄 | 호른과 바순 아래 첼로를 낮게 묶고 여섯 번의 활질에서 멈춘다. |
| `bgm-boss-fog-widow.m4a` | 보스전 — 포그 위도우 | 바이올린과 클라리넷 뒤에서 첫 악절의 약한 엇박이 점점 선명해진다. |
| `bgm-boss-pack-hydra.m4a` | 보스전 — 팩 하이드라 | 바순, 바이올린, 호른이 다섯 번의 불균등한 첼로 강세 위에서 교대한다. |

20곡 모두 D단조 계열로 88.2 BPM, 32마디입니다. 한 곡은 채널당 3,840,000샘플(약 87.075초)이며 44.1 kHz 스테레오 AAC-LC, 목표 96 kbps로 저장합니다. 잔향은 첫 마디로 이어집니다. 장면 전환 시 같은 마디에서 교차 페이드하고 패배하면 재생 속도가 느려집니다.

보스전은 현악기와 호른의 낮은 음, 더블타임(체감 176.4 BPM)으로 긴박하게 편곡했습니다. 신시사이저 없이 실제 악기 녹음(CC0)으로 연주했으며 출처는 [SOURCES.md](SOURCES.md)에 있습니다.

## 효과음

스팀펑크 원자로에 맞춰 카드·칩·동전과 스위치·걸쇠·밸브·증기·철문·모루·불꽃·방전·얼음 녹음을 잘라 겹쳐 만든 모노 44.1 kHz 16-bit WAV 파일입니다. 모두 CC0 음원이며 출처는 [SOURCES.md](SOURCES.md)에 있습니다. 실로폰·종처럼 음정이 울리는 소리는 쓰지 않습니다.

- `score-chip.wav`, `score-mult.wav`, `score-xmult.wav` — 연료가 오를 때, 온도가 더해질 때, 온도가 곱해질 때. 연쇄가 길수록 기계가 빨라지듯 짧고 높아집니다.
- `score-slam.wav`, `score-roll.wav` — 최종 점수 확정과 라운드 점수로 합산될 때
- `fx-*.wav` — 카드 속성과 코어별 고유 발동음(불, 전기, 독, 서리, 금, 공허, 프리즘, 회로, 칼날, 물보라, 단조, 종이)
- `reaction-toxic-blast.wav`, `reaction-acid-current.wav`, `reaction-overcharge.wav`, `reaction-steam-burst.wav`, `reaction-chain-bolt.wav`, `reaction-crystallize.wav` — 6종 원소 반응 폭발음(독성 폭발, 산성 전류, 과충전, 증기 폭발, 연쇄 낙뢰, 결정화)
- `reaction.wav`, `chain-burst.wav`, `critical-sign.wav` — 범용 결정 충돌음(코인 등), 원자로 폭주 대폭발, 6연쇄 이상이 가능한 손패를 뽑았을 때
- `pattern.wav`, `hover.wav` — 패턴 완성, 카드 위에 올렸을 때
- `boss-intro.wav`, `last-hand.wav`, `round-clear.wav`, `tag-gain.wav` — 보스 등장, 마지막 핸드, 라운드 클리어, 건너뛰기 보상
- `deck-setup.wav`, `card-draw.wav`, `card-play.wav`, `card-select.wav` — 덱 준비(카드를 맞추고 걸쇠를 잠금), 카드 보충, 제출·버리기, 선택
- `buy.wav`, `pack-open.wav`, `pack-reveal.wav`, `win.wav`, `lose.wav` — 구매, 팩 개봉·공개, 승리, 패배
