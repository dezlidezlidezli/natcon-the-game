/**
 * M3 Dining hall rush: the local question list.
 *
 * Every question must be answerable by a stranger from the words on screen: arithmetic, picking
 * the dish that fits the needs on your card, or plain logic about queues and procedure. No insider knowledge, no chants as
 * the thing being tested, nothing about juice, and no political cause as the joke.
 */

export type DiningKind = 'dish' | 'change' | 'queue' | 'vote';

export interface DiningQuestion {
  id: string;
  kind: DiningKind;
  prompt: string;
  /** Exactly three options; `answer` is the index of the right one. */
  options: readonly [string, string, string];
  answer: number;
  /** Needs a sum: at most one question in three is maths (see the deck in sim.ts). */
  maths?: boolean;
  /** A two-requirement question: never one of the first two in a round. */
  hard?: boolean;
  /** Dish questions: the needs on the card, and why each option fails ('' for the right one). */
  needs?: readonly Need[];
  why?: readonly string[];
}

/**
 * The non-dish questions are generated, never fixed: each needs a moment's thought (a fraction, a
 * half-plus-one, an abstention, a two-item sum, an off-by-one) and all three options sit close
 * together, so none can be ruled out at a glance. The procedure is the subject, never a cause.
 */
export type ProcKind = 'thirds' | 'quorum' | 'abstain' | 'change2' | 'speakers';
export const PROC_KINDS: readonly ProcKind[] = ['thirds', 'quorum', 'abstain', 'change2', 'speakers'];
/** Gentle enough for the second question of a round (no fractions or abstentions). */
export const EASY_PROC: readonly ProcKind[] = ['change2', 'speakers'];

interface ProcRng {
  int(lo: number, hi: number): number;
  pick<T>(a: readonly T[]): T;
  shuffle<T>(a: readonly T[]): T[];
}

const money = (c: number): string => (c % 100 === 0 ? `$${c / 100}` : `$${(c / 100).toFixed(2)}`);

/** Three distinct options around `ans`: one below and one above, or two on one side. */
function near(rng: ProcRng, ans: number, step: number, lo: number): number[] {
  const shapes = [[-1, 1], [-2, -1], [1, 2]].filter((sh) => ans + sh[0]! * step >= lo);
  const sh = rng.pick(shapes);
  return [ans, ans + sh[0]! * step, ans + sh[1]! * step];
}

function proc(kind: DiningKind, id: string, prompt: string, vals: number[], fmt: (n: number) => string, hard: boolean): DiningQuestion {
  return { id, kind, maths: true, hard, prompt, options: [fmt(vals[0]!), fmt(vals[1]!), fmt(vals[2]!)], answer: 0 };
}

/** A generated arithmetic / procedure question (the right option is index 0; the sim shuffles). */
export function procQuestion(rng: ProcRng, kind: ProcKind, id: string): DiningQuestion {
  const n = String;
  switch (kind) {
    case 'thirds': {
      // 13 to 31 voting; two-thirds rounded up (20 -> 14), the tempting slip is one either side.
      const v = rng.int(13, 31);
      const ans = Math.ceil((2 * v) / 3);
      return proc('vote', id, `Two-thirds needed. ${v} voting. Fewest yes votes to pass?`, near(rng, ans, 1, 1), n, true);
    }
    case 'quorum': {
      // Even memberships only, so "half plus one" is unambiguous.
      const m = 2 * rng.int(12, 28);
      return proc('vote', id, `Quorum is half plus one. ${m} members. How many make quorum?`, near(rng, m / 2 + 1, 1, 1), n, true);
    }
    case 'abstain': {
      // Majority of those voting: the trap is counting the abstainers (majority of everyone present).
      const present = rng.int(24, 40);
      let abst = rng.int(3, 6);
      if ((present - abst) % 2) abst++;
      const voting = present - abst;
      const ans = voting / 2 + 1;
      const trap = Math.floor(present / 2) + 1;
      const third = rng.pick([ans - 1, ans + 1].filter((x) => x !== trap));
      return proc('vote', id, `${present} present, ${abst} abstain. Majority of those voting. Yes votes needed?`, [ans, trap, third], n, true);
    }
    case 'change2': {
      const items: readonly [string, number][] = [['Tea', 250], ['Coffee', 350], ['Muffin', 400], ['Water', 300], ['Wrap', 750], ['Soup', 650], ['Banana', 150], ['Slice', 450]];
      const [a, b] = rng.shuffle(items) as [[string, number], [string, number]];
      const cost = a[1] + b[1];
      const paid = cost < 1000 ? 1000 : 2000;
      return proc('change', id, `${a[0]} ${money(a[1])}, ${b[0].toLowerCase()} ${money(b[1])}. You paid ${money(paid)}. Change?`, near(rng, paid - cost, rng.pick([50, 100]), 50), money, false);
    }
    case 'speakers': {
      const pos = rng.int(6, 11);
      const gone = rng.int(1, 3);
      const ord = pos === 11 ? '11th' : `${pos}th`;
      return proc('queue', id, `You are ${ord} on the speakers list. ${gone === 1 ? 'One' : gone === 2 ? 'Two' : 'Three'} ahead withdraw. How many speak first?`, near(rng, pos - 1 - gone, 1, 1), n, false);
    }
  }
}

// ------------------------------------------------------------------ dishes

/** A need printed on the delegate's card. */
export type Need = 'vegan' | 'vegetarian' | 'glutenFree' | 'dairyFree' | 'nutFree' | 'halalOk';

export const NEED_LABEL: Record<Need, string> = {
  vegan: 'VEGAN',
  vegetarian: 'VEGETARIAN',
  glutenFree: 'GLUTEN-FREE',
  dairyFree: 'DAIRY-FREE',
  nutFree: 'NO NUTS',
  halalOk: 'HALAL',
};

/**
 * A dish on the bain-marie. Each tag is true (plainly fits, from the name alone), false (plainly
 * fails, with `why` saying so in at most four words) or null (depends on the recipe: the dish is
 * never offered for that need, so nothing hinges on insider knowledge such as soy sauce, ghee,
 * rennet or halal certification). Needs are never the joke; the catering is.
 */
export interface Dish {
  name: string;
  tags: Record<Need, boolean | null>;
  why: Partial<Record<Need, string>>;
}

const T = true;
const F = false;
const N = null;
function dish(name: string, vegan: boolean | null, vegetarian: boolean | null, glutenFree: boolean | null, dairyFree: boolean | null, nutFree: boolean | null, halalOk: boolean | null, why: Partial<Record<Need, string>> = {}): Dish {
  return { name, tags: { vegan, vegetarian, glutenFree, dairyFree, nutFree, halalOk }, why };
}

export const DISHES: readonly Dish[] = [
  //    name                      vegan veg  GF   DF   nuts halal
  dish('Lentil dahl + rice', T, T, T, T, T, T),
  dish('Veg curry + rice', T, T, T, T, T, T),
  dish('Garden salad', T, T, T, T, T, T),
  dish('Fruit salad', T, T, T, T, T, T),
  dish('Lukewarm hot chips', T, T, N, T, T, T),
  dish('Veg curry + naan', N, T, F, N, T, T, { glutenFree: 'Naan has gluten' }),
  dish('Pumpkin soup + roll', N, T, F, N, T, T, { glutenFree: 'The roll has gluten' }),
  dish('Beef lasagne', F, F, F, F, T, N, { vegan: 'Lasagne has beef', vegetarian: 'Lasagne has beef', glutenFree: 'Lasagne has pasta', dairyFree: 'Lasagne has cheese' }),
  dish('Cheese toastie', F, T, F, F, T, N, { vegan: 'Toastie has cheese', glutenFree: 'Toastie is bread', dairyFree: 'Toastie has cheese' }),
  dish('Ham and cheese toastie', F, F, F, F, T, F, { vegan: 'Toastie has ham', vegetarian: 'Toastie has ham', glutenFree: 'Toastie is bread', dairyFree: 'Toastie has cheese', halalOk: 'Ham is pork' }),
  dish('Chicken satay skewers', F, F, N, N, F, N, { vegan: 'Satay has chicken', vegetarian: 'Satay has chicken', nutFree: 'Satay has peanuts' }),
  dish('Pesto pasta', F, T, F, F, F, N, { vegan: 'Pesto has cheese', glutenFree: 'Pasta has gluten', dairyFree: 'Pesto has cheese', nutFree: 'Pesto has pine nuts' }),
  dish('Pork sausage roll', F, F, F, N, T, F, { vegan: 'Sausage is pork', vegetarian: 'Sausage is pork', glutenFree: 'Pastry has gluten', halalOk: 'Pork is not halal' }),
  dish('Bacon and egg roll', F, F, F, N, T, F, { vegan: 'Roll has bacon', vegetarian: 'Roll has bacon', glutenFree: 'The roll has gluten', halalOk: 'Bacon is pork' }),
  dish('Egg fried rice', F, T, N, T, T, N, { vegan: 'Fried rice has egg' }),
  dish('Grilled chicken + rice', F, F, T, T, T, N, { vegan: 'Dish has chicken', vegetarian: 'Dish has chicken' }),
  dish('Mac and cheese', F, T, F, F, T, N, { vegan: 'Mac has cheese', glutenFree: 'Macaroni has gluten', dairyFree: 'Mac has cheese' }),
  dish('Yoghurt + berries', F, T, T, F, T, N, { vegan: 'Yoghurt is dairy', dairyFree: 'Yoghurt is dairy' }),
  dish('Peanut noodle salad', N, T, N, T, F, N, { nutFree: 'Noodles have peanuts' }),
  dish('Almond cake', N, T, N, N, F, N, { nutFree: 'Cake has almonds' }),
];

/** Needs asked one at a time (the first delegates), and the pairs asked later. */
export const ONE_NEEDS: readonly Need[] = ['vegan', 'vegetarian', 'glutenFree', 'dairyFree', 'nutFree', 'halalOk'];
export const TWO_NEEDS: readonly (readonly [Need, Need])[] = [
  ['vegan', 'glutenFree'],
  ['vegetarian', 'glutenFree'],
  ['glutenFree', 'dairyFree'],
  ['vegan', 'nutFree'],
  ['vegetarian', 'nutFree'],
  ['dairyFree', 'nutFree'],
];

export const fits = (d: Dish, needs: readonly Need[]): boolean => needs.every((n) => d.tags[n] === true);
/** Needs this dish plainly fails (null never counts as a fail). */
export const fails = (d: Dish, needs: readonly Need[]): Need[] => needs.filter((n) => d.tags[n] === false);
export const dishByName = new Map(DISHES.map((d) => [d.name, d]));

interface PickRng {
  pick<T>(a: readonly T[]): T;
  shuffle<T>(a: readonly T[]): T[];
}

/**
 * A dish question for the given needs: exactly one offered dish fits them all; every other one
 * plainly fails at least one. With two needs, at least one distractor fails exactly one of them
 * (a close call, e.g. veg curry with naan for vegan + gluten-free).
 */
export function dishQuestion(rng: PickRng, needs: readonly Need[], id: string): DiningQuestion {
  const right = rng.pick(DISHES.filter((d) => fits(d, needs)));
  const wrong = DISHES.filter((d) => fails(d, needs).length > 0);
  let picks: Dish[];
  if (needs.length === 1) picks = rng.shuffle(wrong).slice(0, 2);
  else {
    const close = rng.pick(wrong.filter((d) => fails(d, needs).length === 1));
    picks = [close, rng.pick(wrong.filter((d) => d !== close))];
  }
  const opts = rng.shuffle([right, ...picks]);
  const card = needs.map((n) => NEED_LABEL[n]).join(' and ');
  return {
    id,
    kind: 'dish',
    hard: needs.length > 1,
    prompt: `Your card says ${card}. Which dish?`,
    options: opts.map((d) => d.name) as unknown as readonly [string, string, string],
    answer: opts.indexOf(right),
    needs,
    why: opts.map((d) => (d === right ? '' : (d.why[fails(d, needs)[0] as Need] as string))),
  };
}
