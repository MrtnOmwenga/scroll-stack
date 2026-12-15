// What the phone has open right now. The comments sheet and a chat poll every few seconds while open, so a
// thread fetched within the last few polls is on screen: a reply landing there is already seen, so it goes into
// the inbox as read and doesn't buzz the phone.
const WINDOW_MS = 10_000;
const lastSeen = new Map<string, number>();

export const threadKey = {
  video: (id: number) => `video:${id}`,
  chat: (personaId: string) => `chat:${personaId}`,
  room: () => "room",
};

export function viewing(key: string) {
  lastSeen.set(key, Date.now());
}

export function isViewing(key: string) {
  const t = lastSeen.get(key);
  return t !== undefined && Date.now() - t < WINDOW_MS;
}
