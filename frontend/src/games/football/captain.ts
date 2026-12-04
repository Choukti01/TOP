export const skinTones = ["#694331", "#86513a", "#bc805c", "#d5a184", "#e3b89d"];
export const bootTones = ["#efe7d4", "#24222b", "#ee7254", "#65d9b7"];
export const hairTones = ["#21191a", "#51342c", "#8a4b2c", "#c69a54"];
export const trimTones = ["#b38f6f", "#f2f1ed", "#d86671", "#252128"];
export type Captain = { name: string; number: number; skin: string; boots: string; hair: "crop" | "curls" | "shaved"; hairTone: string; trim: string; build: "lean" | "balanced" | "strong"; foot: "left" | "right" };
export function captainFrom(value: unknown): Captain {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Captain>;
  return { name: typeof v.name === "string" && v.name.trim() ? v.name.trim().slice(0,16) : "Captain",
    number: typeof v.number === "number" && Number.isInteger(v.number) && v.number >= 1 && v.number <= 99 ? v.number : 10,
    skin: skinTones.includes(v.skin ?? "") ? v.skin! : skinTones[2]!,
    boots: bootTones.includes(v.boots ?? "") ? v.boots! : bootTones[0]!,
    hair: v.hair === "shaved" || v.hair === "curls" ? v.hair : "crop",
    hairTone: hairTones.includes(v.hairTone ?? "") ? v.hairTone! : hairTones[0]!,
    trim: trimTones.includes(v.trim ?? "") ? v.trim! : trimTones[0]!,
    build: v.build === "lean" || v.build === "strong" ? v.build : "balanced",
    foot: v.foot === "left" ? "left" : "right" };
}
