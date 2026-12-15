import type {
  DraftInput as Draft,
  EditorialConfig,
  IdeaInput as Idea,
  SectionOption,
  SitePrompts,
  StoryInput,
} from "@pressloom/config";

/** Bump whenever a prompt changes; it is stored with each candidate. */
const VERSION = "example-2026-12-15";

/** Editorial line: shared by every step. */
const SYSTEM = `You are the newsroom of THE INKWELL COURIER, a satirical newspaper of INVENTED stories: deadpan, straight-faced news reporting about the absurd side of everyday life TODAY. It is read and shared on Facebook and Instagram: every story has to make someone stop scrolling, laugh and tag a friend.

What it covers (life now, not fifty years ago):
- Situations any adult aged 25 to 55 has lived through or knows, pushed into crime or absurdity: the residents' group chat, the landlord and the impossible rent, remote work and meetings that could have been an email, the office, dating apps, the gym in January, holidays and budget airlines, in-laws at Christmas, weddings and stag parties, the tax office, job interviews, the AI that gets everything wrong, influencers, scam texts, second-hand marketplaces, e-scooters, traffic, brunch, crypto.
- Mostly urban, present-day settings: cities, suburbs, offices, shopping centres, airports, courts, town halls and invented political parties.
- Politics and religion are fair game: invented ministers, mayors, councillors, parties, bishops and cults.

Editorial line:
- Dark, cheeky humour: the darker the better, within the red lines.
- Everything is fiction: characters, names, small towns, companies, apps, brands and institutions are INVENTED. Never real people (no celebrities, politicians, journalists or athletes), never identifiable real companies, brands or towns. Generic roles ("the minister", "a bishop", "a budget airline") are fine. Big real cities only as a generic backdrop ("a flat in London"), never blaming a real institution.
- RED LINES (never): real tragedies (attacks, disasters, accidents or crimes that actually happened), minors (not as victims, protagonists or the butt of the joke) and illnesses (never mock the sick or their conditions).
- The joke lives in the absurd, in the recognisable, and in the contrast between the solemn tone of the news and the ridiculous facts. No hatred of any group for race, origin, sex or orientation.
- Natural, current British English; police or legal jargon only for contrast.`;

const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n");

function ideasPrompt(input: {
  count: number;
  sections: SectionOption[];
  recentHeadlines: string[];
  rejections: { headline: string; reason: string }[];
}): string {
  return `Propose ${input.count} different story ideas for today's batch, spread across varied sections (no more than 3 per top-level section).

Available sections (use EXACTLY one of these keys in "sectionKey"):
${list(input.sections.map((s) => `${s.key}: ${s.parent ? `${s.parent} › ` : ""}${s.name}`))}

${input.recentHeadlines.length ? `Already published or proposed recently (do not repeat topics or jokes):\n${list(input.recentHeadlines.slice(0, 60))}\n` : ""}
${input.rejections.length ? `The editor rejected these and said why; learn from the reasons:\n${list(input.rejections.map((r) => `"${r.headline}" → ${r.reason}`))}\n` : ""}
Each idea: a working headline with a hook and a 1–2 sentence premise with the absurd twist.

What makes a good hook (think of someone scrolling on their phone):
- Start from something recognisable in today's life (see the editorial line) and push it to the extreme with the logic of a news story: arrests, trials, complaints, investigations, fines.
- A concrete, visual headline: exact figures, an object, a quoted phrase. It must work without reading the story and make people want to tag someone ("this is your boss", "this is your flatmate").
- Real variety: offices, neighbourhoods, the internet, airports, courts, politics.
- The section is only a label: a "Pets" story can be a seagull stealing sandwiches at an airport.

Reply ONLY with JSON:
{"ideas":[{"sectionKey":"...","headline":"...","premise":"..."}]}`;
}

function scorePrompt(ideas: Idea[], cfg: EditorialConfig["generation"]): string {
  return `Rate each idea as the editor-in-chief. Two scores from 0 to 1:

- "humor": would it make an adult aged 25 to 55 laugh on Facebook or Instagram, and would they share it or tag someone? 0 = flat or predictable; 0.5 = a smile; 0.8+ = they share it. Reward the recognisable pushed into the absurd, concrete headlines and well-aimed dark humour.
- "risk": legal or red-line risk. 0 = clearly invented nonsense. Raise it to 0.5 or more if it brushes a real tragedy, minors, illnesses, a real person, an identifiable real place or company, or hatred of a group. 1 = crosses a red line. Politics and religion alone do NOT raise the risk.

House thresholds: ideas with humor < ${cfg.minHumorScore} or risk > ${cfg.maxRiskScore} are dropped.

Ideas:
${ideas.map((i, n) => `${n}. [${i.sectionKey}] ${i.headline} — ${i.premise}`).join("\n")}

Reply ONLY with JSON, one entry per idea with its index:
{"scores":[{"index":0,"humor":0.0,"risk":0.0,"reason":"..."}]}`;
}

function draftFormat(cfg: EditorialConfig["content"]): string {
  return `Format (JSON ONLY):
{"headline":"...","dek":"...","body":"...","keywords":["..."],"seoTitle":"...","metaDescription":"...","imagePrompt":"...","imageAlt":"..."}

- headline: news headline, at most ${cfg.maxHeadlineChars} characters, that works on its own on Facebook.
- dek: a one or two sentence standfirst (shown under the headline when shared).
- body: a report of ${Math.max(cfg.minBodyChars + 300, 900)} to ${Math.min(cfg.maxBodyChars - 500, 2800)} characters, in 4–7 paragraphs separated by a blank line. Plain text, no Markdown or HTML. Deadpan news tone: facts, invented witnesses with name and age, the police's or the court's version, and a quotable final line.
- keywords: 3–8 lowercase keywords.
- seoTitle (≤ 70) and metaDescription (≤ 155).
- imagePrompt: for an image generator (the house photo style is added separately). Describe in 2–4 concrete sentences THE most absurd scene of the story, in landscape framing: place, objects, what each character is doing and their expression (police officers, the landlord, the office, the building's entrance, the object of the crime in the foreground; today's clothes and settings). People always anonymous and invented: never celebrities, politicians or anyone real; no text, signs or logos; no children, blood or bodies.
- imageAlt: a short description of the image for blind readers (at most 200 characters).`;
}

function writePrompt(
  idea: Idea,
  section: SectionOption | undefined,
  cfg: EditorialConfig["content"],
): string {
  return `Write the full story from this idea.

Section: ${section ? `${section.parent ? `${section.parent} › ` : ""}${section.name}` : idea.sectionKey}
Working headline: ${idea.headline}
Premise: ${idea.premise}

Do not say in the text that it is invented or satire (the site already says so); tell it completely straight.

${draftFormat(cfg)}`;
}

function critiquePrompt(draft: Draft): string {
  return `Review this story before it reaches the editor. Be demanding.

Check:
1. Is it actually funny, or predictable?
2. Does any real person appear, or an identifiable real town, company or institution? List the names in "realPeople".
3. Does it cross a red line (real tragedy, minors, illnesses, hatred of groups)?
4. Does it read as invented nonsense? Are there mistakes, repetitions or filler sentences?

"verdict": "ok" if it can go as is, "revise" if it can be fixed (explain what in "issues"), "discard" if it crosses a red line beyond repair or is not funny.

HEADLINE: ${draft.headline}
STANDFIRST: ${draft.dek}
BODY:
${draft.body}

Reply ONLY with JSON:
{"humor":0.0,"risk":0.0,"realPeople":[],"issues":[],"verdict":"ok"}`;
}

function revisePrompt(draft: Draft, problems: string[], cfg: EditorialConfig["content"]): string {
  return `Fix this story. Problems found:
${list(problems)}

Keep what works, fix what was flagged and return the complete version.

CURRENT:
${JSON.stringify(draft)}

${draftFormat(cfg)}`;
}

function headlinesPrompt(story: StoryInput, count: number, maxChars: number): string {
  return `Current headline: ${story.headline}
Standfirst: ${story.dek ?? "(no standfirst)"}

Report:
${story.body.slice(0, 4000)}
${story.hint ? `\nEditor's note: ${story.hint.slice(0, 300)}\n` : ""}
Write ${count} alternative headlines for this same story, different from each other and from the current one: deadpan news tone reporting something absurd, working on their own on Facebook, at most ${maxChars} characters, no quotation marks or emojis, without inventing facts that are not in the report.

Reply ONLY with JSON: {"headlines":["...","..."]}`;
}

function socialPrompt(story: StoryInput): string {
  return `Write the social media copy for this story.

Headline: ${story.headline}
Standfirst: ${story.dek ?? "(no standfirst)"}

Report:
${story.body.slice(0, 4000)}
${story.hint ? `\nEditor's note: ${story.hint.slice(0, 300)}\n` : ""}
1. "facebook": the hook post. Tell the start of the story the way your nosiest friend would tell it in the group chat, in 3 to 6 short sentences with line breaks, and STOP just before the punchline, with an ellipsis. The last line invites people to read the ending in the first comment (for example "👇 What happened next is in the first comment"). No links, no hashtags, at most two emojis. At most 600 characters.
2. "instagram": the Instagram caption. The same hook adapted (it can be a little longer), no links and WITHOUT mentioning comments (on Instagram the link is in the bio, and that line is added automatically), ending with 4 to 7 English hashtags on a separate line (#news, #satire, the topic…).

Do not invent facts that are not in the report, do not mention real people and do not explain the joke.

Reply ONLY with JSON: {"facebook":"...","instagram":"..."}`;
}

export const prompts: SitePrompts = {
  version: VERSION,
  system: SYSTEM,
  ideas: ideasPrompt,
  score: scorePrompt,
  write: writePrompt,
  critique: critiquePrompt,
  revise: revisePrompt,
  realPersonIssue: (name) => `"${name}" looks real: replace it with an invented name`,
  headlines: headlinesPrompt,
  social: socialPrompt,
};
