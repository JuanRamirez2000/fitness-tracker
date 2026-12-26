/** What to eat and drink around a run, by how long it is. General sports-nutrition guidance. */
export function fuelTip(sport: string | null, seconds: number | null): string | null {
  if (sport !== "run" || !seconds) return null;
  const minutes = seconds / 60;
  if (minutes >= 75) return "Fuel: carbs before, then 30–60 g an hour with water and salt.";
  if (minutes >= 45) return "Fuel: a carb snack 30–60 min before, and drink water.";
  return "Fuel: water is enough. Have a small snack first if you haven't eaten in 3 h.";
}
