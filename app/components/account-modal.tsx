"use client";

import { useState, type FormEvent } from "react";
import { NICKNAME_MAX, nicknameProblem, passwordProblem } from "../../lib/account-rules";
import type { UserProfile } from "../../lib/server/contracts";
import { logIn, signUp, type Account } from "../../lib/ui/account";
import { Modal } from "./modal";

export function AccountModal({ user, onEntered, onSignOut, onClose }: {
  user: UserProfile | null;
  onEntered: (account: Account) => void;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}) {
  const [joining, setJoining] = useState(false);
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    try {
      await action();
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : "잠시 뒤 다시 시도하세요.");
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const wrong = joining ? nicknameProblem(nickname) ?? passwordProblem(password) : null;
    if (wrong) {
      setProblem(wrong);
      return;
    }
    attempt(async () => {
      const account = await (joining ? signUp : logIn)(nickname, password);
      if (!account) throw new Error("로그인하지 못했습니다. 다시 시도하세요.");
      onEntered(account);
    });
  }

  if (user) {
    return (
      <Modal title="내 계정" onClose={onClose}>
        <div className="account-form">
          <p className="account-form__name">{user.displayName}</p>
          <p>진행과 열린 덱이 계정에 저장됩니다. 다른 기기에서 로그인하면 이어집니다.</p>
          {problem && <p className="account-form__problem" role="alert">{problem}</p>}
          <button type="button" className="secondary-button" disabled={busy} onClick={() => attempt(onSignOut)}>로그아웃</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={joining ? "새 계정" : "로그인"} onClose={onClose}>
      <form className="account-form" onSubmit={submit}>
        <div className="account-form__tabs">
          {[false, true].map((value) => (
            <button type="button" key={String(value)} aria-pressed={joining === value} className={joining === value ? "is-on" : ""} onClick={() => { setJoining(value); setProblem(""); }}>
              {value ? "새 계정" : "로그인"}
            </button>
          ))}
        </div>
        <label>
          닉네임
          <input value={nickname} maxLength={NICKNAME_MAX} required autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(event) => setNickname(event.target.value)} />
        </label>
        <label>
          비밀번호
          <input type="password" value={password} required autoComplete={joining ? "new-password" : "current-password"} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {joining && <p>닉네임은 랭킹에 보입니다. 이메일을 받지 않아 비밀번호를 잊으면 되찾을 수 없습니다.</p>}
        {problem && <p className="account-form__problem" role="alert">{problem}</p>}
        <button type="submit" className="primary-button" disabled={busy}>{busy ? "확인 중…" : joining ? "계정 만들기" : "로그인"}</button>
      </form>
    </Modal>
  );
}
