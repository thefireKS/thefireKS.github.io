import fs from "fs";
import path from "path";
import { z } from "zod";

const CATALOG_PATH = path.resolve("./src/data/games.json");

const GameSchema = z.object({
  id: z.number(),
  title: z.string(),
  short_text: z.string().optional(),
  url: z.string(),
  cover_url: z.string().regex(/^\/(?!\/)/, "Game covers must use a local site path.").optional(),
  published: z.boolean().optional(),
  published_at: z.string().nullable().optional(),
  type: z.string().optional(),
  p_android: z.boolean().optional(),
  p_osx: z.boolean().optional(),
  p_linux: z.boolean().optional(),
  p_windows: z.boolean().optional(),
  downloads_count: z.number().optional(),
});

const GamesSchema = z.object({
  games: z.array(GameSchema),
});

export type Game = z.infer<typeof GameSchema>;
export type Games = z.infer<typeof GamesSchema>;

export function getGamePublishedDate(game: Game): Date | null {
  if (!game.published_at) {
    return null;
  }

  const publishedAt = game.published_at.replace(" ", "T");
  const date = new Date(`${publishedAt}Z`);

  return Number.isNaN(date.getTime()) ? null : date;
}

/** The catalog and its covers are maintained locally; no external API is used. */
export async function getAllGames(): Promise<Games> {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
  return GamesSchema.parse(catalog);
}
