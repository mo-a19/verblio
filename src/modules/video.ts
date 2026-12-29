/** Outside video services sit behind this one function. Without a Daily key, lessons use a clearly labelled test room. */
export type Video = { kind: "daily"; url: string } | { kind: "test" };
const call = async (path: string, body: object) => {
  const r = await fetch(`https://api.daily.co/v1/${path}`, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${process.env.DAILY_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Daily ${path} returned ${r.status}`);
  return r.json();
};
export const videoProvider = () => (process.env.DAILY_API_KEY ? "daily" : "test");
export async function createRoom(name: string, opens: Date, closes: Date, people = 2): Promise<string | null> {
  if (videoProvider() === "test") return null;
  return (await call("rooms", { name, privacy: "private", properties: { nbf: Math.floor(+opens / 1000), exp: Math.floor(+closes / 1000), max_participants: people, eject_at_room_exp: true } })).url;
}
export async function joinVideo(room: { roomName: string; roomUrl: string | null }, name: string, owner: boolean, closes: Date): Promise<Video> {
  if (!room.roomUrl) return { kind: "test" };
  const { token } = await call("meeting-tokens", { properties: { room_name: room.roomName, user_name: name, is_owner: owner, exp: Math.floor(+closes / 1000), eject_at_token_exp: true } });
  return { kind: "daily", url: `${room.roomUrl}?t=${token}` };
}
