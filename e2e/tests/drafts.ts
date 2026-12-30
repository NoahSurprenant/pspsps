import { readFile } from "node:fs/promises";
import { adminCookie, expect } from "./game";

/** Loads the rooms of ContentDrafts.json as the admin and publishes them all together; nothing when an earlier file's tests have. */
export async function publishDrafts(baseUrl: string): Promise<void> {
  const { name, value } = adminCookie();
  const ask = async (path: string, method = "POST"): Promise<Response> => {
    const response = await fetch(new URL(path, baseUrl), { method, headers: { Cookie: `${name}=${value}`, Origin: baseUrl } });
    expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
    return response;
  };
  const { rooms } = JSON.parse(await readFile("../src/Pspsps.Application/Rooms/ContentDrafts.json", "utf8")) as { rooms: { id: string }[] };
  const live = (await (await ask("/api/admin/rooms", "GET")).json()) as { roomId: string; published: number | null }[];
  if (rooms.every(({ id }) => live.some((room) => room.roomId === id && room.published !== null))) return;
  const { problems } = (await (await ask("/api/admin/import")).json()) as { problems: string[] };
  expect(problems, "the import's problems").toEqual([]);
  const others = rooms.filter((room) => room.id !== "town-square").map((room) => `with=${encodeURIComponent(room.id)}`).join("&");
  await ask(`/api/admin/rooms/town-square/publish?${others}`);
}
