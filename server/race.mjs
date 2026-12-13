import { puzzle } from '../docs/engine.mjs';
export * from '../docs/engine.mjs';

export function dailyRace(now) {
  const day = new Date(now).toISOString().slice(0,10);
  let seed = Number(day.replaceAll('-',''));
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  const weekend = [0,6].includes(new Date(now).getUTCDay());
  const level = weekend ? 'Hard' : 'Medium';
  return { ...puzzle(level,random), level, daily:day, players:[], pause:null, start:now, solo:true, end:0, winner:null };
}
