"use client";

import type { ReactNode } from "react";

import type { UserProfile } from "../../lib/server/contracts";
import type { FullscreenState } from "../../lib/ui/use-fullscreen";
import type { useGameAudio } from "../use-game-audio";
import { Modal } from "./modal";

/** How fast a hand is counted, as a factor on every pause between two steps. */
export const SCORE_SPEEDS = {
  slow: { label: "느리게", pace: 1.45 },
  normal: { label: "보통", pace: 1 },
  fast: { label: "빠르게", pace: 0.65 },
  turbo: { label: "최고 속도", pace: 0.4 },
} as const;

export type ScoreSpeed = keyof typeof SCORE_SPEEDS;
export const DEFAULT_SPEED: ScoreSpeed = "normal";
export const isScoreSpeed = (value: unknown): value is ScoreSpeed => typeof value === "string" && value in SCORE_SPEEDS;

function Row({ title, help, children }: { readonly title: string; readonly help: string; readonly children: ReactNode }) {
  return <div className="setting-row"><span><b>{title}</b><small>{help}</small></span>{children}</div>;
}

function Toggle({ title, help, value, onChange }: { readonly title: string; readonly help: string; readonly value: boolean; readonly onChange: (value: boolean) => void }) {
  return (
    <Row title={title} help={help}>
      <button type="button" role="switch" aria-checked={value} aria-label={title} className={`toggle${value ? " on" : ""}`} onClick={() => onChange(!value)}><i /></button>
    </Row>
  );
}

function Volume({ id, label, value, onChange }: { readonly id: string; readonly label: string; readonly value: number; readonly onChange: (value: number) => void }) {
  return (
    <>
      <label className="range-label" htmlFor={id}>{label}</label>
      <input id={id} type="range" min="0" max="1" step="0.05" value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </>
  );
}

export interface SettingsModalProps {
  readonly user: UserProfile | null;
  readonly online: boolean;
  readonly audio: ReturnType<typeof useGameAudio>;
  readonly fullscreen: FullscreenState;
  readonly highContrast: boolean;
  readonly reducedMotion: boolean;
  readonly autoLandscape: boolean;
  readonly scoreSpeed: ScoreSpeed;
  readonly guideDone: boolean;
  readonly onAccount: () => void;
  /** Only during a run. */
  readonly onLobby?: () => void;
  readonly onControls: () => void;
  readonly onHighContrast: (value: boolean) => void;
  readonly onReducedMotion: (value: boolean) => void;
  readonly onAutoLandscape: (value: boolean) => void;
  readonly onScoreSpeed: (value: ScoreSpeed) => void;
  readonly onReplayGuide: () => void;
  readonly onClose: () => void;
}

export function SettingsModal(props: SettingsModalProps) {
  const { user, online, audio, fullscreen, scoreSpeed, guideDone, onLobby } = props;
  return (
    <Modal title="설정" onClose={props.onClose}>
      <div className="settings-body">
        <section>
          <span className="kicker">게임</span>
          {onLobby && (
            <Row title="로비로 나가기" help="진행은 저장되며 이어하기로 돌아올 수 있습니다.">
              <button type="button" className="secondary-button" onClick={onLobby}>로비로</button>
            </Row>
          )}
          <Row title="출력 계산 속도" help="카드를 낸 뒤 출력이 오르는 빠르기입니다.">
            <div className="setting-choice" role="radiogroup" aria-label="출력 계산 속도">
              {(Object.keys(SCORE_SPEEDS) as ScoreSpeed[]).map((speed) => (
                <button type="button" role="radio" key={speed} aria-checked={speed === scoreSpeed} onClick={() => props.onScoreSpeed(speed)}>
                  {SCORE_SPEEDS[speed].label}
                </button>
              ))}
            </div>
          </Row>
          <Row title="조작 도움말" help="카드 조작과 단축키를 봅니다.">
            <button type="button" className="secondary-button" onClick={props.onControls}>보기</button>
          </Row>
          <Row title="첫 판 안내" help={guideDone ? "표준 노심 첫 스테이지의 안내를 다시 켭니다." : "다음 표준 노심 새 게임에서 나옵니다."}>
            <button type="button" className="secondary-button" disabled={!guideDone} onClick={props.onReplayGuide}>다시 보기</button>
          </Row>
        </section>
        <section>
          <span className="kicker">오디오</span>
          <Toggle title="배경 음악" help="상점과 보스마다 다른 배경음" value={audio.musicEnabled} onChange={audio.toggleMusic} />
          <Volume id="music-volume" label="배경 음악 볼륨" value={audio.musicVolume} onChange={audio.setMusicVolume} />
          <Toggle title="효과음" help="카드, 출력, 상점 효과" value={audio.effectsEnabled} onChange={audio.toggleEffects} />
          <Volume id="effects-volume" label="효과음 볼륨" value={audio.effectsVolume} onChange={audio.setEffectsVolume} />
        </section>
        <section>
          <span className="kicker">접근성 · 화면</span>
          {fullscreen.available && (
            <Row title="전체화면" help={fullscreen.active ? "전체화면 모드를 종료합니다." : "주소창을 숨기고 전체화면으로 플레이합니다."}>
              <button type="button" className="secondary-button" onClick={fullscreen.toggle}>{fullscreen.active ? "전체화면 끄기" : "전체화면"}</button>
            </Row>
          )}
          <Toggle title="모바일 자동 가로 화면" help="세로로 들고 있어도 회전 잠금을 풀지 않고 가로 모드로 표시합니다." value={props.autoLandscape} onChange={props.onAutoLandscape} />
          <Toggle title="고대비 모드" help="패널과 텍스트의 대비를 높입니다." value={props.highContrast} onChange={props.onHighContrast} />
          <Toggle title="모션 줄이기" help="출력 팝업과 카드 이동 애니메이션을 줄입니다." value={props.reducedMotion} onChange={props.onReducedMotion} />
        </section>
        <section>
          <span className="kicker">계정</span>
          <div className="account-card">
            <i>{user?.displayName.slice(0, 1) ?? "게"}</i>
            <div><b>{user?.displayName ?? "게스트 플레이어"}</b><small>{user ? "진행이 계정에 저장됩니다." : "진행이 이 기기에만 저장됩니다."}</small></div>
            <button type="button" onClick={props.onAccount}>{user ? "계정" : "로그인"}</button>
          </div>
          <p className="settings-help">{user ? "다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있습니다." : "로그인하면 다른 기기에서 이어 하고, 랭킹에 참여할 수 있습니다."}</p>
          <Row title={online ? "온라인 연결됨" : "오프라인 플레이 중"} help={online ? "대기 중인 작업을 자동으로 전송합니다." : "진행 기록을 기기에 안전하게 보관합니다."}>
            <i className={online ? "sync-light on" : "sync-light"} />
          </Row>
        </section>
      </div>
    </Modal>
  );
}
