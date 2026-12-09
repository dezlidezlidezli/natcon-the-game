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

export const QUESTIONS: readonly DiningQuestion[] = [
  // Change: plain arithmetic, always with the word "Change?".
  // Round sums only: whole dollars or 50c.
  { id: 'chg-water', kind: 'change', maths: true, prompt: 'Water $3.50. You paid $5. Change?', options: ['$1.50', '$2.50', '$0.50'], answer: 0 },
  { id: 'chg-chips', kind: 'change', maths: true, prompt: 'Chips $4. You paid $5. Change?', options: ['$2', '$3', '$1'], answer: 2 },
  { id: 'chg-coffee', kind: 'change', maths: true, prompt: 'Coffee $6. You paid $10. Change?', options: ['$3', '$4', '$5'], answer: 1 },
  { id: 'chg-muesli', kind: 'change', maths: true, prompt: 'Muesli bar $2.50. You paid $3. Change?', options: ['$1.50', '$0.50', '$1'], answer: 1 },
  { id: 'chg-sandwich', kind: 'change', maths: true, prompt: 'Sandwich $7. You paid $10. Change?', options: ['$4', '$3', '$2'], answer: 1 },
  { id: 'chg-coffees', kind: 'change', maths: true, hard: true, prompt: 'Two coffees, $4 each. You paid $10. Change?', options: ['$6', '$2', '$4'], answer: 1 },
  { id: 'chg-two', kind: 'change', maths: true, prompt: 'Two waters, $3 each. You paid $10. Change?', options: ['$7', '$6', '$4'], answer: 2 },

  // Queues: counting and plain logic.
  { id: 'q-leave', kind: 'queue', maths: true, prompt: 'Six people ahead. Two leave. How many ahead now?', options: ['4', '8', '3'], answer: 0 },
  { id: 'q-cut', kind: 'queue', maths: true, hard: true, prompt: 'Eight people ahead. Three leave, then one cuts in. How many ahead now?', options: ['5', '6', '4'], answer: 1 },
  { id: 'q-wait', kind: 'queue', maths: true, prompt: 'Lunch opens at 12:00. It is 11:45. Minutes to wait?', options: ['45', '15', '5'], answer: 1 },
  { id: 'q-speak', kind: 'queue', prompt: 'You are 3rd on the speakers list. How many go first?', options: ['3', '2', '1'], answer: 1 },

  // Meeting procedure: counting votes and following the chair.
  { id: 'v-quorum', kind: 'vote', maths: true, prompt: 'Quorum is 50 and 47 are here. How many short?', options: ['3', '7', '13'], answer: 0 },
  { id: 'v-pass', kind: 'vote', prompt: 'Needs a majority. 9 yes, 4 no. Result?', options: ['Lost', 'Passed', 'Tied'], answer: 1 },
  { id: 'v-thirds', kind: 'vote', maths: true, hard: true, prompt: 'Needs two thirds. 7 yes, 5 no. Result?', options: ['Passed', 'Lost', 'Tied'], answer: 1 },
  { id: 'v-lost', kind: 'vote', prompt: 'Needs a majority. 6 yes, 8 no. Result?', options: ['Passed', 'Tied', 'Lost'], answer: 2 },
];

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
