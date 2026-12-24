import type {
  CardEnhancement,
  CardPackKind,
  DeckWorkKind,
} from "./types";

export const GARAGE_OFFER_COUNTS = {
  mods: 2,
  pattern: 2,
  /** One cell of the rack holds either deck work or a catalyst. */
  special: 1,
  packs: 2,
} as const;

export const DECK_WORK_CONFIG: Readonly<
  Record<
    DeckWorkKind,
    {
      readonly name: string;
      readonly description: string;
      readonly price: number;
      readonly symbol: string;
    }
  >
> = {
  remove: {
    name: "원소 폐기",
    description: "카드 1장을 런 덱에서 제거합니다. 덱은 최소 20장을 유지합니다.",
    price: 4,
    symbol: "−",
  },
  clone: {
    name: "원소 복제",
    description: "선택한 카드와 같은 카드를 1장 추가합니다.",
    price: 5,
    symbol: "+",
  },
  recolor: {
    name: "원소 변환",
    description: "선택한 카드의 색을 지정된 원소로 변경합니다.",
    price: 3,
    symbol: "C",
  },
  "shift-up": {
    name: "가열",
    description: "선택한 카드 숫자를 +1 합니다. 9에는 사용할 수 없습니다.",
    price: 3,
    symbol: "↑",
  },
  "shift-down": {
    name: "냉각",
    description: "선택한 카드 숫자를 -1 합니다. 0에는 사용할 수 없습니다.",
    price: 3,
    symbol: "↓",
  },
  charge: {
    name: "연료 주입",
    description: "선택한 카드가 연소할 때마다 연료 +25",
    price: 4,
    symbol: "P",
  },
  amplify: {
    name: "과열 코팅",
    description: "선택한 카드가 연소할 때마다 온도 +4",
    price: 5,
    symbol: "H",
  },
};

export const CARD_ENHANCEMENT_CONFIG: Readonly<
  Record<
    CardEnhancement,
    {
      readonly name: string;
      readonly description: string;
      readonly power?: number;
      readonly hype?: number;
      readonly coins?: number;
    }
  >
> = {
  charged: {
    name: "충전",
    description: "연소 시 연료 +25",
    power: 25,
  },
  amplified: {
    name: "과열",
    description: "연소 시 온도 +4",
    hype: 4,
  },
  minted: {
    name: "결정",
    description: "연소 시 +2¢",
    coins: 2,
  },
  overclocked: {
    name: "임계",
    description: "연소 시 연료 +35, 온도 +5",
    power: 35,
    hype: 5,
  },
};

export const CARD_PACK_CONFIG: Readonly<
  Record<
    CardPackKind,
    {
      readonly name: string;
      readonly description: string;
      readonly price: number;
      readonly symbol: string;
    }
  >
> = {
  standard: {
    name: "기본 연료팩",
    description: "숫자 카드 3장을 공개하고 1장을 선택합니다.",
    price: 4,
    symbol: "ST",
  },
  large: {
    name: "대형 연료팩",
    description: "숫자 카드 5장을 공개하고 2장을 선택합니다.",
    price: 6,
    symbol: "LG",
  },
  premium: {
    name: "농축 연료팩",
    description: "희귀 개조 카드 5장을 공개하고 2장을 선택합니다.",
    price: 8,
    symbol: "PR",
  },
  modifier: {
    name: "코어 팩",
    description: "코어 3개를 공개하고 1개를 장착합니다.",
    price: 6,
    symbol: "MD",
  },
  upgrade: {
    name: "강화 팩",
    description: "강화 효과 3개 중 1개를 골라 덱 카드에 부여합니다.",
    price: 5,
    symbol: "UP",
  },
  pattern: {
    name: "패턴 팩",
    description: "패턴 3개를 공개하고 1개의 레벨을 올립니다.",
    price: 4,
    symbol: "PT",
  },
  "pattern-large": {
    name: "대형 패턴 팩",
    description: "패턴 5개를 공개하고 2개의 레벨을 올립니다.",
    price: 7,
    symbol: "PL",
  },
  catalyst: {
    name: "촉매 팩",
    description: "촉매 카드 3장을 공개하고 1장을 가집니다.",
    price: 5,
    symbol: "CT",
  },
  supply: {
    name: "기본 연료팩",
    description: "숫자 카드 3장을 공개하고 1장을 선택합니다.",
    price: 4,
    symbol: "ST",
  },
  glitch: {
    name: "농축 연료팩",
    description: "희귀 개조 카드 5장을 공개하고 2장을 선택합니다.",
    price: 8,
    symbol: "PR",
  },
};

// 20 cards keeps deck-thinning meaningful without making a four-hand round
// immediately run dry now that discarded cards never recycle mid-round.
export const MINIMUM_RUN_DECK_SIZE = 20;
export const RESERVE_BONUS_STEP = 5;
export const RESERVE_BONUS_CAP = 5;
export const UNUSED_HAND_BONUS_CAP = 3;
