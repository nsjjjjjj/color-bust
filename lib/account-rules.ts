/** Sign-up rules shared by the form and the server. */
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 12;
export const PASSWORD_MIN = 8;
/** The password hash ignores everything after 72 bytes. */
const PASSWORD_MAX_BYTES = 72;

export function cleanNickname(value: string): string {
  return value.normalize("NFC").trim();
}

/** Two nicknames with the same key are the same account. */
export function nicknameKey(nickname: string): string {
  return cleanNickname(nickname).toLowerCase();
}

export function nicknameProblem(value: string): string | null {
  const nickname = cleanNickname(value);
  if (nickname.length < NICKNAME_MIN || nickname.length > NICKNAME_MAX) {
    return `닉네임은 ${NICKNAME_MIN}~${NICKNAME_MAX}자로 정해 주세요.`;
  }
  return /^[0-9A-Za-z가-힣_]+$/.test(nickname) ? null : "닉네임은 한글, 영어, 숫자, 밑줄(_)만 쓸 수 있습니다.";
}

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.`;
  return new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES ? "비밀번호가 너무 깁니다." : null;
}
