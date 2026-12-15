import { describe, expect, it } from "vitest";
import { site } from "@pressloom/site";
import type { ChatLike } from "./json.ts";
import { defaultLinkComment, writeSocialCopy } from "./social.ts";

const model = (reply: unknown): ChatLike => ({
  async invoke() {
    return { content: JSON.stringify(reply) };
  },
});

const story = {
  headline: "Cat claims a pension",
  dek: "Six years",
  body: "Text. ".repeat(40),
};

describe("writeSocialCopy", () => {
  it("drops links and puts the bio line between the text and the hashtags", async () => {
    const out = await writeSocialCopy(
      model({
        facebook:
          "Nobody in Catford suspected the cat.\nUntil the bank's letter arrived…\nhttps://news.example.com/x\n👇 What happened next is in the first comment",
        instagram:
          "Nobody in Catford suspected the cat… www.news.example.com\nWhat happened, in the first comment.\n👇\n#news #satire #cats",
      }),
      story,
    );
    expect(out.socialHook).not.toMatch(/https?:|example\.com/);
    expect(out.socialHook).toContain("first comment");
    expect(out.instagramCaption).toBe(
      `Nobody in Catford suspected the cat…\n\n${site.social.instagramBioLine}\n\n#news #satire #cats`,
    );
  });

  it("adds the bio line even without hashtags", async () => {
    const out = await writeSocialCopy(
      model({ facebook: "x".repeat(50), instagram: "A very clever cat claims what is not his." }),
      story,
    );
    expect(out.instagramCaption.endsWith(site.social.instagramBioLine)).toBe(true);
  });

  it("builds the link comment", () => {
    const url = "https://news.example.com/en/a/b";
    expect(defaultLinkComment(url)).toBe(site.social.linkComment(url));
    expect(defaultLinkComment(url)).toContain(url);
  });
});
