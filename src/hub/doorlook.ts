/**
 * Each door's own identity: an awning/sign colour and a tiny pixel icon (7x7, '#' = ink,
 * 'o' = light) drawn on its name sign, so no two doors look alike.
 */
import type { MinigameId } from '../sim/ids';
import { PAL } from '../view/render/palette';

export interface DoorLook {
  /** Sign / awning colour. */
  col: string;
  /** Text colour on the sign. */
  fg: string;
  icon: readonly string[];
}

const DARK = '#1a1a22';

export const DOOR_LOOK: Record<MinigameId, DoorLook> = {
  // a $50 note
  checkin: { col: PAL.flyer[4], fg: DARK, icon: ['#######', '#ooooo#', '#o###o#', '#o#o#o#', '#o###o#', '#ooooo#', '#######'] },
  // a cup of punch
  punch: { col: PAL.flyer[0], fg: PAL.paper, icon: ['.......', '#######', '#ooooo#', '.#ooo#.', '.#ooo#.', '..###..', '.#####.'] },
  // a room key
  keytowel: { col: PAL.flyer[2], fg: PAL.paper, icon: ['.###...', '#o.o#..', '#...#..', '.###...', '..#....', '..##...', '..###..'] },
  // a fork and plate
  dining: { col: PAL.regional[1], fg: PAL.paper, icon: ['#.#.###', '#.#.#o#', '###.#o#', '.#..#o#', '.#..###', '.#.....', '.#.....'] },
  // a cog
  cog: { col: PAL.marker[1], fg: DARK, icon: ['..#.#..', '.#####.', '##o#o##', '.##.##.', '##o#o##', '.#####.', '..#.#..'] },
  // a megaphone
  chant: { col: PAL.flyer[3], fg: DARK, icon: ['.....#.', '....##.', '#.###o#', '##ooo##', '#.###o#', '....##.', '.....#.'] },
  // a microphone
  media: { col: PAL.media[1], fg: PAL.paper, icon: ['..###..', '.#ooo#.', '.#ooo#.', '..###..', '#..#..#', '.#####.', '...#...'] },
  // a bell
  quorum: { col: PAL.unity[1], fg: PAL.paper, icon: ['...#...', '..###..', '.#ooo#.', '.#ooo#.', '#ooooo#', '#######', '...#...'] },
  // a briefcase
  bizcomm: { col: PAL.leaf[1], fg: PAL.paper, icon: ['..###..', '..#.#..', '#######', '#ooooo#', '###o###', '#ooooo#', '#######'] },
  // a raised hand
  enbloc: { col: PAL.you[1], fg: DARK, icon: ['.#.#.#.', '.#.#.#.', '.#####.', '######.', '.#####.', '..###..', '..###..'] },
} as Record<MinigameId, DoorLook>;

/** Draw an icon at (x, y) in a 2D context (one pixel per cell). */
export function drawIcon(ctx: CanvasRenderingContext2D, icon: readonly string[], x: number, y: number, ink: string, light: string): void {
  for (let r = 0; r < icon.length; r++) {
    const row = icon[r]!;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '#') ctx.fillStyle = ink;
      else if (ch === 'o') ctx.fillStyle = light;
      else continue;
      ctx.fillRect(x + c, y + r, 1, 1);
    }
  }
}
