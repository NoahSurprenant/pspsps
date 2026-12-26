import { describe, expect, it } from "vitest";
import { bubbleHeight, bubbleLineLength, bubbleMillisecondsFor, bubbleOffsetY, CatLook, nameLabelTop, wrapBubble } from "./look";

const t0 = 1_000_000;

describe("CatLook", () => {
  it("starts in the pose the room says the cat is in", () => {
    expect(new CatLook("sleep").pose).toBe("sleep");
    expect(new CatLook(null).pose).toBeUndefined();
  });

  it("holds sit and sleep; meow and wave don't change the pose", () => {
    const look = new CatLook();

    look.emote("sit", t0);
    expect(look.pose).toBe("sit");
    look.emote("meow", t0);
    look.emote("wave", t0);
    expect(look.pose).toBe("sit");
    look.emote("sleep", t0);
    expect(look.pose).toBe("sleep");
  });

  // The cat may still be walking on screen when the emote arrives: only a new walk ends the pose, not time passing.
  it("keeps a pose until the cat is sent somewhere new", () => {
    const look = new CatLook();
    look.emote("sit", t0);

    expect(look.bubbleAt(t0 + 60_000)).toBeUndefined();
    expect(look.pose).toBe("sit");

    look.walk();
    expect(look.pose).toBeUndefined();
  });

  it("snores while asleep, and the snore comes back after a chat line or a meow", () => {
    const look = new CatLook();
    look.emote("sleep", t0);
    expect(look.bubbleAt(t0)).toBe("z z z");

    look.say("five more minutes", t0 + 1_000);
    expect(look.bubbleAt(t0 + 2_000)).toBe("five more minutes");
    expect(look.bubbleAt(t0 + 1_000 + CatLook.bubbleMilliseconds + 1)).toBe("z z z");

    look.emote("meow", t0 + 10_000);
    expect(look.bubbleAt(t0 + 10_001)).toBe("meow!");
    expect(look.bubbleAt(t0 + 10_000 + CatLook.meowMilliseconds + 1)).toBe("z z z");

    look.walk();
    expect(look.bubbleAt(t0 + 60_000)).toBeUndefined();
  });

  it("dances until it walks, with music over it, and the music comes back after a chat line", () => {
    const look = new CatLook();
    look.emote("dance", t0);
    expect(look.pose).toBe("dance");
    expect(look.bubbleAt(t0)).toBe("♪ ♫");

    look.say("nice moves", t0 + 1_000);
    expect(look.bubbleAt(t0 + 2_000)).toBe("nice moves");
    expect(look.bubbleAt(t0 + 1_000 + CatLook.bubbleMilliseconds + 1)).toBe("♪ ♫");

    look.walk();
    expect(look.bubbleAt(t0 + 60_000)).toBeUndefined();
  });

  it("doesn't cut a chat line short with a meow: both show, then the line alone", () => {
    const look = new CatLook();
    look.say("come here", t0);

    look.emote("meow", t0 + 1_000);

    expect(look.bubbleAt(t0 + 1_001)).toBe("come here\nmeow!");
    expect(look.bubbleAt(t0 + 1_000 + CatLook.meowMilliseconds + 1)).toBe("come here");
    expect(look.bubbleAt(t0 + CatLook.bubbleMilliseconds + 1)).toBeUndefined();
  });

  it("shows a meow on its own for a moment", () => {
    const look = new CatLook();
    look.emote("meow", t0);

    expect(look.bubbleAt(t0 + 1)).toBe("meow!");
    expect(look.bubbleAt(t0 + CatLook.meowMilliseconds + 1)).toBeUndefined();
  });

  it("shows a chat line for a while when awake", () => {
    const look = new CatLook();
    look.say("pspsps", t0);

    expect(look.bubbleAt(t0 + 1)).toBe("pspsps");
    expect(look.bubbleAt(t0 + CatLook.bubbleMilliseconds + 1)).toBeUndefined();
  });

  it("drops the chat line at once when the cat is muted, keeping a meow and a snore", () => {
    const look = new CatLook("sleep");
    look.say("go away", t0);
    look.emote("meow", t0);

    look.hush();

    expect(look.bubbleAt(t0 + 1)).toBe("meow!");
    expect(look.bubbleAt(t0 + CatLook.meowMilliseconds + 1)).toBe("z z z");
  });

  it("raises a paw for a moment, in any pose", () => {
    const look = new CatLook("sleep");
    expect(look.wavingAt(t0)).toBe(false);

    look.emote("wave", t0);

    expect(look.wavingAt(t0 + 100)).toBe(true);
    expect(look.wavingAt(t0 + CatLook.waveMilliseconds + 1)).toBe(false);
    expect(look.pose).toBe("sleep");
  });

  it("meows for a moment, and counts each meow so the animation starts again", () => {
    const look = new CatLook();
    expect(look.meowingAt(t0)).toBe(false);

    look.emote("meow", t0);
    expect(look.meowingAt(t0 + 100)).toBe(true);
    expect(look.meows).toBe(1);
    look.emote("meow", t0 + 200);
    expect(look.meows).toBe(2);

    expect(look.meowingAt(t0 + 200 + CatLook.meowMilliseconds + 1)).toBe(false);
  });

  it("throws with a raised paw for a short moment, shorter than a wave, keeping its pose", () => {
    const look = new CatLook("sit");
    look.threw(t0);

    expect(look.wavingAt(t0 + 100)).toBe(true);
    expect(CatLook.throwMilliseconds).toBeLessThan(CatLook.waveMilliseconds);
    expect(look.wavingAt(t0 + CatLook.throwMilliseconds + 1)).toBe(false);
    expect(look.pose).toBe("sit");
  });
});

describe("a bubble's lines", () => {
  it("leaves a short line as it is", () => {
    expect(wrapBubble("pspsps")).toBe("pspsps");
    expect(wrapBubble("come here\nmeow!")).toBe("come here\nmeow!");
  });

  it("breaks a long line between words, no line longer than a phone's screen has room for", () => {
    const tour = "Peakside Village! Take the tour guide quiz at this booth, warm up in the Lodge, or climb to Scratching Peaks.";
    const lines = wrapBubble(tour).split("\n");

    expect(lines.join(" ")).toBe(tour);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(bubbleLineLength);
    expect(lines).toHaveLength(4);
  });

  it("breaks a word longer than a line, a long link among them, into pieces that fit", () => {
    const link = "https://example.com/a/very/long/path/that/goes/on/and/on?with=a&query=string";
    const lines = wrapBubble(`see ${link} now`).split("\n");

    expect(lines.join("").replaceAll(" ", "")).toBe(`see${link}now`);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(bubbleLineLength);
    expect(lines[0]).toBe("see");
  });

  it("breaks writing without spaces (Chinese, Japanese) where it must, each wide character counting as two", () => {
    const chinese = "猫咪们在小镇广场上玩耍然后去咖啡馆喝牛奶再去商店买帽子最后回家睡觉";
    const lines = wrapBubble(chinese).split("\n");

    expect(lines.join("")).toBe(chinese);
    expect(lines.length).toBeGreaterThan(1);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(bubbleLineLength / 2);
  });

  it("never splits an emoji, even one made of several", () => {
    const family = "👩‍👩‍👧";
    const lines = wrapBubble(`${family.repeat(20)} 🐱`).split("\n");

    expect(lines.join("").replaceAll(" ", "")).toBe(`${family.repeat(20)}🐱`);
    for (const line of lines.slice(0, -1)) expect(line.replaceAll(family, "")).toBe("");
    expect(lines.length).toBeGreaterThan(1);
  });
});

describe("where a bubble hangs", () => {
  it("keeps its bottom above the cat's name, however many lines it has, a one-line bubble where it always was", () => {
    for (const lines of [1, 2, 4]) {
      const bottom = bubbleOffsetY(lines) + bubbleHeight(lines) / 2;
      expect(bottom, `${lines} lines`).toBeLessThan(nameLabelTop);
      expect(nameLabelTop - bottom, `${lines} lines`).toBeLessThan(15);
    }
    expect(bubbleOffsetY(1)).toBe(-42);
  });
});

describe("how long a bubble shows", () => {
  it("shows a short line six seconds, and a long one longer, by its length", () => {
    expect(bubbleMillisecondsFor("pspsps")).toBe(CatLook.bubbleMilliseconds);
    expect(bubbleMillisecondsFor("x".repeat(117))).toBeGreaterThanOrEqual(10_000);
    expect(bubbleMillisecondsFor("x".repeat(120))).toBeGreaterThan(bubbleMillisecondsFor("x".repeat(80)));

    const look = new CatLook();
    const tour = "x".repeat(117);
    look.say(tour, t0);
    expect(look.bubbleAt(t0 + CatLook.bubbleMilliseconds + 1_000)).toBe(tour);
    expect(look.bubbleAt(t0 + bubbleMillisecondsFor(tour) + 1)).toBeUndefined();
  });
});
