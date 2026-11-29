// Thin client for the Hall of Blooms leaderboard served by the Netlify Server.
export interface ScoreRow {
  id: number;
  name: string;
  score: number;
  level: number;
  zone: string;
  kills: number;
  createdAt: string;
}

export async function fetchScores(window: "all" | "today"): Promise<ScoreRow[]> {
  const res = await fetch(`/api/scores?window=${window}`);
  if (!res.ok) throw new Error(`Leaderboard unavailable (${res.status})`);
  const data = (await res.json()) as { scores: ScoreRow[] };
  return data.scores;
}

export async function submitScore(run: {
  name: string;
  score: number;
  level: number;
  zone: string;
  kills: number;
  durationSec: number;
}): Promise<{ id: number; rank: number }> {
  const res = await fetch("/api/scores", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(run),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Could not save run (${res.status})`);
  return data as { id: number; rank: number };
}
