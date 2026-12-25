import { EncodedPacketSink } from "mediabunny";
// StabilizingBN 1.0.82 main.js
export async function sourceRate(track) {
  const times = [];
  let endTime = -Infinity;
  for await (const packet of new EncodedPacketSink(track).packets(
    undefined, undefined, { metadataOnly: true },
  )) {
    times.push(packet.timestamp);
    endTime = Math.max(endTime, packet.timestamp + packet.duration);
    // Bound metadata reads for long videos. Never use a partial count as the average.
    if (times.length > 1200) break;
  }
  times.sort((a, b) => a - b);
  // MOV edit lists may leave a hidden lead-in before presentation zero.
  // Keep packets in the decoder, but exclude their cadence and timestamps.
  const hidden = times.findIndex(t => t >= 0);
  if (hidden > 0) times.splice(0, hidden);
  const cadence = rateFromTimes(times);
  if (!cadence) return null;
  const average = times.length <= 1200 && endTime > times.at(-1)
    ? times.length / (endTime - times[0]) : null;
  return { preroll: hidden > 0, first: times[0], cadence, average, count: times.length <= 1200 ? times.length : null };
}
function rateFromTimes(times) {
  const gaps = times.slice(1).map((t, i) => t - times[i])
    .filter(dt => dt > 0).sort((a, b) => a - b);
  if (!gaps.length) return null;
  const rate = 1 / gaps[Math.floor(gaps.length / 2)];
  // Millisecond time bases alternate short/long frames.
  const mean = gaps.length / (times.at(-1) - times[0]);
  // Prefer the dominant interval over an average distorted by missing
  // frames or a brief low-rate section. Average only for coarse time bases.
  const deviation = Math.abs(mean - rate) / rate;
  const nominal = deviation > 0.002 && deviation < 0.05 ? mean : rate;
  // A 16,667 µs time base reads as 59.9988. Remove rounding noise,
  // retaining fractional cadences such as 60000/1001.
  const nearest = Math.round(nominal);
  if (nearest > 0 && Math.abs(nominal - nearest) < nominal * 0.0001)
    return nearest;
  return +nominal.toFixed(6);
}

