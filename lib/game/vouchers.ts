import { BOSSES_TO_WIN } from "./bosses";
import { deckOf, type DeckDefinition } from "./decks";
import { RESERVE_BONUS_CAP } from "./garage-config";
import { hashSeed, shuffle } from "./rng";
import type { RunState, VoucherId, VoucherShopOffer } from "./types";

export const VOUCHER_PRICE = 10;

export interface VoucherDefinition {
  readonly id: VoucherId;
  readonly name: string;
  readonly description: string;
}

export const VOUCHER_CATALOG: Readonly<Record<VoucherId, VoucherDefinition>> = {
  "spare-hand": { id: "spare-hand", name: "보조 점화기", description: "라운드마다 점화 +1" },
  "spare-discard": { id: "spare-discard", name: "배출 펌프", description: "라운드마다 배출 +1" },
  "wide-hand": { id: "wide-hand", name: "확장 거치대", description: "손패 +1장" },
  "core-socket": { id: "core-socket", name: "보조 소켓", description: "코어 슬롯 +1" },
  wholesale: { id: "wholesale", name: "도매 계약", description: "보급소의 모든 상품 25% 할인" },
  "reroll-valve": { id: "reroll-valve", name: "재가동 밸브", description: "재보급 비용 -2¢" },
  interest: { id: "interest", name: "예비금 회로", description: "예비금 이자 최대 +4¢" },
  "reactor-amp": { id: "reactor-amp", name: "반응 증폭기", description: "원소 반응 위력 +50%" },
};

export const VOUCHER_IDS = Object.keys(VOUCHER_CATALOG) as VoucherId[];
export const WHOLESALE_FACTOR = 0.75;
export const REROLL_VALVE_COINS = 2;

export interface TableRules extends DeckDefinition {
  readonly reserveCap: number;
  readonly rerollDiscount: number;
}

type RuleSource = Pick<RunState, "deckId" | "heat" | "vouchers">;

/** The deck's rules with everything this run has installed. */
export function rulesOf(run: RuleSource): TableRules {
  const deck = deckOf(run);
  const has = (id: VoucherId) => Number(run.vouchers?.includes(id) ?? false);
  return {
    ...deck,
    hands: deck.hands + has("spare-hand"),
    discards: deck.discards + has("spare-discard"),
    handSize: deck.handSize + has("wide-hand"),
    coreSlots: deck.coreSlots + has("core-socket"),
    priceFactor: deck.priceFactor * (has("wholesale") ? WHOLESALE_FACTOR : 1),
    reactionPower: deck.reactionPower * (has("reactor-amp") ? 1.5 : 1),
    reserveCap: RESERVE_BONUS_CAP * (has("interest") ? 2 : 1),
    rerollDiscount: has("reroll-valve") * REROLL_VALVE_COINS,
  };
}

type VoucherSource = RuleSource & Pick<RunState, "seed" | "ante">;

function voucherOrder(run: VoucherSource): readonly VoucherId[] {
  // Five core slots is all the table holds.
  const pool = VOUCHER_IDS.filter((id) => id !== "core-socket" || deckOf(run).coreSlots < 5);
  return shuffle(pool, hashSeed(`${run.seed}:vouchers`)).values;
}

/** One upgrade per stage, fixed by the seed; a missed one can come round again later. */
export function voucherForStage(run: VoucherSource): VoucherId | null {
  const order = voucherOrder(run);
  const id = order[(run.ante - 1) % order.length];
  return run.vouchers?.includes(id) ? null : id;
}

/** What a reroll may bring: anything not installed, except what a later stage is going to deliver. */
export function spareVouchers(run: VoucherSource): readonly VoucherId[] {
  const order = voucherOrder(run);
  const coming = order.slice(run.ante, BOSSES_TO_WIN);
  return order.filter((id) => !run.vouchers?.includes(id) && !coming.includes(id));
}

export function voucherOffer(run: VoucherSource): VoucherShopOffer | null {
  const voucherId = voucherForStage(run);
  return voucherId && { id: `voucher-${run.ante}-${voucherId}`, kind: "voucher", price: VOUCHER_PRICE, voucherId };
}
