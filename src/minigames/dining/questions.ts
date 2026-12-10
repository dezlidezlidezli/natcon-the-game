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
      // 13 to 31 voting, never a multiple of 3 (so "at least two-thirds" has one clear answer:
      // 20 -> 14, not an arguable 12-of-18); the tempting slip is one either side.
      let v = rng.int(13, 31);
      if (v % 3 === 0) v++;
      const ans = Math.ceil((2 * v) / 3);
      return proc('vote', id, `${v} vote. Two-thirds or more must say yes. Fewest yes votes?`, near(rng, ans, 1, 1), n, true);
    }
    case 'quorum': {
      // Even memberships only, so "half plus one" is unambiguous.
      const m = 2 * rng.int(12, 28);
      return proc('vote', id, `Quorum is half plus one. ${m} members. Quorum is?`, near(rng, m / 2 + 1, 1, 1), n, true);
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
      // "More than half" of an even number of voters: no tie to argue about.
      return proc('vote', id, `${present} here, ${abst} abstain. Yes must be over half of votes cast. Fewest?`, [ans, trap, third], n, true);
    }
    case 'change2': {
      // Conference procedure, not shopping: fees paid at the registration desk.
      const items: readonly [string, number][] = [['Dinner', 3500], ['Late fee', 1500], ['Badge', 500], ['Day pass', 2500], ['Observer pass', 2000], ['Agenda', 300]];
      const [a, b] = rng.shuffle(items) as [[string, number], [string, number]];
      const cost = a[1] + b[1];
      const paid = cost < 5000 ? 5000 : 10000;
      return proc('change', id, `${a[0]} ${money(a[1])} + ${b[0].toLowerCase()} ${money(b[1])}. Paid ${money(paid)}. Change?`, near(rng, paid - cost, 100, 100), money, false);
    }
    case 'speakers': {
      const pos = rng.int(6, 11);
      const gone = rng.int(1, 3);
      const ord = pos === 11 ? '11th' : `${pos}th`;
      return proc('queue', id, `You're ${ord} to speak. ${gone === 1 ? 'One' : gone === 2 ? 'Two' : 'Three'} ahead withdraw. How many before you?`, near(rng, pos - 1 - gone, 1, 1), n, false);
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
  // dahl is often cooked in ghee: vegan / dairy-free depend on the recipe, so never asked
  dish('Lentil dahl + rice', N, T, T, N, T, T),
  // the coconut carries "no dairy" (play-test: plain "veg curry" did not); coconut and nut
  // allergies are an argument, so it is never offered for NO NUTS
  dish('Veg coconut curry', T, T, T, T, N, T),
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
  // peanut noodles often carry fish sauce: vegetarian depends on the recipe
  dish('Peanut noodle salad', N, N, N, T, F, N, { nutFree: 'Noodles have peanuts' }),
  dish('Almond cake', N, T, N, N, F, N, { nutFree: 'Cake has almonds' }),
];

/** Needs asked one at a time (the first delegates), and the pairs asked later. */
/** VEGETARIAN alone is never asked: every dish that fails it has meat, so it would be "spot the
 *  one without meat" (it is still asked in pairs, where the close call is a veg dish). */
export const ONE_NEEDS: readonly Need[] = ['vegan', 'glutenFree', 'dairyFree', 'nutFree'];
export const TWO_NEEDS: readonly (readonly [Need, Need])[] = [
  ['vegan', 'glutenFree'],
  ['vegetarian', 'glutenFree'],
  ['glutenFree', 'dairyFree'],
  ['vegan', 'nutFree'],
  ['vegetarian', 'nutFree'],
  ['dairyFree', 'nutFree'],
  // HALAL only in a pair: the close call is a non-pork dish that fails the other need
  ['halalOk', 'glutenFree'],
];

export const fits = (d: Dish, needs: readonly Need[]): boolean => needs.every((n) => d.tags[n] === true);
/** Needs this dish plainly fails (null never counts as a fail). */
export const fails = (d: Dish, needs: readonly Need[]): Need[] => needs.filter((n) => d.tags[n] === false);
export const dishByName = new Map(DISHES.map((d) => [d.name, d]));

interface PickRng {
  pick<T>(a: readonly T[]): T;
  shuffle<T>(a: readonly T[]): T[];
}

/** The dish plainly has meat (it fails vegetarian): one obvious ground for vegan and vegetarian. */
export const hasMeat = (d: Dish): boolean => d.tags.vegetarian === false;

/** The dish plainly has pork (it fails halal): the one obvious ground for HALAL. */
export const hasPork = (d: Dish): boolean => d.tags.halalOk === false;

/**
 * Is this set of offered dishes a fair question for `needs`? Exactly one fits; every other one
 * plainly fails at least one need. With two needs, at least one distractor plainly SATISFIES one
 * of them and fails the other (a close call, e.g. veg curry with naan for vegan + gluten-free).
 * When a need is vegan or vegetarian, at most one distractor has meat, so the question is never
 * "spot the one without meat" (play-test giveaway: two meat dishes against one veg one).
 */
export function fairDishOptions(ds: readonly Dish[], needs: readonly Need[]): boolean {
  if (ds.filter((d) => fits(d, needs)).length !== 1) return false;
  const wrong = ds.filter((d) => !fits(d, needs));
  if (!wrong.every((d) => fails(d, needs).length > 0)) return false;
  if (needs.length === 2 && !wrong.some((d) => fails(d, needs).length === 1 && needs.some((n) => d.tags[n] === true))) return false;
  if (needs.some((n) => n === 'vegan' || n === 'vegetarian') && wrong.filter(hasMeat).length > 1) return false;
  if (needs.includes('halalOk') && wrong.filter(hasPork).length > 1) return false;
  return true;
}

/** A dish question for the given needs, always passing `fairDishOptions`. */
export function dishQuestion(rng: PickRng, needs: readonly Need[], id: string): DiningQuestion {
  const right = rng.pick(DISHES.filter((d) => fits(d, needs)));
  const wrong = DISHES.filter((d) => fails(d, needs).length > 0);
  const diet = needs.some((n) => n === 'vegan' || n === 'vegetarian');
  let picks: Dish[];
  if (needs.length === 1) {
    const meat = diet ? rng.shuffle(wrong.filter(hasMeat)).slice(0, 1) : [];
    const rest = rng.shuffle(wrong.filter((d) => !diet || !hasMeat(d)));
    picks = rng.shuffle([...meat, ...rest]).slice(0, 2);
  } else {
    const close = rng.pick(wrong.filter((d) => fails(d, needs).length === 1 && needs.some((n) => d.tags[n] === true)));
    const halal = needs.includes('halalOk');
    picks = [close, rng.pick(wrong.filter((d) => d !== close && !(diet && hasMeat(close) && hasMeat(d)) && !(halal && hasPork(close) && hasPork(d))))];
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

/**
 * Words in a dish name that a common reading says break a need. A dish tagged as fitting a need
 * must not carry one (tested), unless an `unless` word in the name settles it. Reviewed by hand
 * along with every name in REVIEWED_DISHES.
 */
export const NAME_CONTRADICTS: readonly { word: RegExp; needs: readonly Need[]; unless?: RegExp }[] = [
  { word: /beef|chicken|ham|bacon|pork|sausage|lasagne|satay/i, needs: ['vegan', 'vegetarian'] },
  { word: /cheese|yoghurt|pesto|cake/i, needs: ['vegan', 'dairyFree'] },
  { word: /egg/i, needs: ['vegan'] },
  { word: /naan|roll|toastie|pasta|mac|noodle|pastry|cake|bread/i, needs: ['glutenFree'] },
  { word: /peanut|almond|satay|pesto/i, needs: ['nutFree'] },
  { word: /dahl|curry/i, needs: ['vegan', 'dairyFree'], unless: /coconut/i },
  { word: /coconut/i, needs: ['nutFree'] },
  { word: /chips|fried/i, needs: ['glutenFree'] },
  { word: /noodle/i, needs: ['vegetarian'] },
];
/** Every dish name has been read against its tags by a person; a new name must be added here. */
export const REVIEWED_DISHES: readonly string[] = [
  'Lentil dahl + rice', 'Veg coconut curry', 'Garden salad', 'Fruit salad', 'Lukewarm hot chips',
  'Veg curry + naan', 'Pumpkin soup + roll', 'Beef lasagne', 'Cheese toastie', 'Ham and cheese toastie',
  'Chicken satay skewers', 'Pesto pasta', 'Pork sausage roll', 'Bacon and egg roll', 'Egg fried rice',
  'Grilled chicken + rice', 'Mac and cheese', 'Yoghurt + berries', 'Peanut noodle salad', 'Almond cake',
];
