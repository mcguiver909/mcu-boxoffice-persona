import personasJson from "@/data/personas.json";
import modelJson from "@/data/model.json";
import filmsJson from "@/data/films.json";

export type Persona = {
  id: "loyal_core" | "lapsed_old" | "skeptic" | "event_casual";
  name: string;
  tagline: string;
  rule: string;
  views: string[];
  voice: string[];
  signal: string;
  examples: { 작품: string; 좋아요: number; 댓글: string }[];
  count: number;
  share: number;
  by_year: Record<string, number>;
  count_ext: number | null;
  emotion: Record<string, number>;
  system: string;
};

export type Film = {
  title: string;
  release: string;
  audience: number | null;
  grade: number | null;
  prev_ref: number | null;
  is_sequel: number;
  is_avengers: number;
  covid: number;
  n_rel: number;
  net: number;
  fatigue: number;
  cynicism: number;
  anticipation: number;
  theater_sure: number;
  skeptic: number;
  used: boolean;
};

export const personas = personasJson as Persona[];
export const model = modelJson;
export const films = filmsJson as Film[];

export const PERSONA_COLOR: Record<Persona["id"], string> = {
  loyal_core: "var(--c-core)",
  lapsed_old: "var(--c-lapsed)",
  skeptic: "var(--c-skeptic)",
  event_casual: "var(--c-casual)",
};

export function getPersona(id: string) {
  return personas.find((p) => p.id === id);
}
