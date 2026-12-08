/**
 * M3 Dining hall rush: the local question list.
 *
 * Every question must be answerable by a stranger from the words on screen: arithmetic, reading a
 * card or lanyard, or plain logic about queues and procedure. No insider knowledge, no chants as
 * the thing being tested, nothing about juice, and no political cause as the joke.
 */

export type DiningKind = 'lanyard' | 'change' | 'tray' | 'queue' | 'vote';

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

  // Trays: match the words on your card (always spelled out, never abbreviated).
  { id: 'try-v', kind: 'tray', prompt: 'Your card says VEGETARIAN. Which tray?', options: ['Gluten-free tray', 'Vegetarian tray', 'Dairy-free tray'], answer: 1 },
  { id: 'try-gf', kind: 'tray', prompt: 'Your card says GLUTEN-FREE. Which tray?', options: ['Gluten-free tray', 'Vegan tray', 'Halal tray'], answer: 0 },
  { id: 'try-vg', kind: 'tray', prompt: 'Your card says VEGAN. Which tray?', options: ['Vegetarian tray', 'Dairy-free tray', 'Vegan tray'], answer: 2 },
  { id: 'try-vnf', kind: 'tray', hard: true, prompt: 'Your card says VEGAN and NUT-FREE. Which tray?', options: ['Vegan tray', 'Vegan nut-free tray', 'Nut-free tray'], answer: 1 },
  { id: 'try-gdf', kind: 'tray', hard: true, prompt: 'Your card says GLUTEN-FREE and DAIRY-FREE. Which tray?', options: ['Gluten-free tray', 'Gluten- and dairy-free', 'Dairy-free tray'], answer: 1 },
  { id: 'try-df', kind: 'tray', prompt: 'Your card says DAIRY-FREE. Which tray?', options: ['Dairy-free tray', 'Gluten-free tray', 'Nut-free tray'], answer: 0 },

  // Queues: counting and plain logic.
  { id: 'q-leave', kind: 'queue', maths: true, prompt: 'Six people ahead. Two leave. How many ahead now?', options: ['4', '8', '3'], answer: 0 },
  { id: 'q-cut', kind: 'queue', maths: true, hard: true, prompt: 'Eight people ahead. Three leave, then one cuts in. How many ahead now?', options: ['5', '6', '4'], answer: 1 },
  { id: 'q-wait', kind: 'queue', maths: true, prompt: 'Lunch opens at 12:00. It is 11:45. Minutes to wait?', options: ['45', '15', '5'], answer: 1 },
  { id: 'q-ticket', kind: 'queue', prompt: 'Ticket 47 is called. You hold 47. You:', options: ['Wait', 'Leave', 'Go up'], answer: 2 },
  { id: 'q-tray', kind: 'queue', prompt: 'Sign: ONE TRAY EACH. You have one. Take more?', options: ['None', 'One', 'Two'], answer: 0 },
  { id: 'q-speak', kind: 'queue', prompt: 'You are 3rd on the speakers list. How many go first?', options: ['3', '2', '1'], answer: 1 },

  // Meeting procedure: counting votes and following the chair.
  { id: 'v-favour', kind: 'vote', prompt: 'Chair: "All in favour?" You are in favour. You:', options: ['Sit still', 'Raise hand', 'Leave'], answer: 1 },
  { id: 'v-quorum', kind: 'vote', maths: true, prompt: 'Quorum is 50 and 47 are here. How many short?', options: ['3', '7', '13'], answer: 0 },
  { id: 'v-pass', kind: 'vote', prompt: 'Needs a majority. 9 yes, 4 no. Result?', options: ['Lost', 'Passed', 'Tied'], answer: 1 },
  { id: 'v-thirds', kind: 'vote', maths: true, hard: true, prompt: 'Needs two thirds. 7 yes, 5 no. Result?', options: ['Passed', 'Lost', 'Tied'], answer: 1 },
  { id: 'v-lost', kind: 'vote', prompt: 'Needs a majority. 6 yes, 8 no. Result?', options: ['Passed', 'Tied', 'Lost'], answer: 2 },
  { id: 'v-time', kind: 'vote', prompt: 'Chair: "Two minutes each." You have spoken two. You:', options: ['Sit down', 'Speed up', 'Start over'], answer: 0 },
];
