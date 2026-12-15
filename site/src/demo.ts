import type { DemoStory } from "@pressloom/config";

/**
 * Invented stories published by `pnpm db:seed:demo`, so a fresh install has a front page
 * before the generator runs. Local development only: the seed refuses to run in production.
 */
export const demo: readonly DemoStory[] = [
  {
    sectionKey: "crime",
    headline: "Man arrested for stealing 300 metres of queue outside a bakery",
    dek: "He joined the back of the line every morning, waited for someone to stand behind him and left without buying anything.",
    paragraphs: [
      "Police in the market town of Little Fenwick have arrested a 58-year-old man on suspicion of the continuous theft of queue. According to the charge sheet, for eleven months he went to the bakery on the high street every morning, joined the back of the line, waited for another customer to arrive and then left without buying a single loaf.",
      '"At first we thought he was just indecisive," said the baker, Maureen, who raised the alarm. "Then I saw him in the queue at the chemist, at the bank and, in the afternoon, at the doughnut van. That\'s when it clicked." Investigators estimate that the suspect had built up more than 300 metres of queue, a figure that, according to a police source, "has not been seen around here since the January sales of 2009".',
      'A search of his flat turned up a notebook with detailed peak-time schedules, a folding stool and a flask of tea. He told magistrates he was "only looking" and that a queue "belongs to everyone". He was released on bail on condition that he stays at least 50 metres away from any line of more than three people.',
    ],
  },
  {
    sectionKey: "office-life",
    headline: "Company replaces all meetings with emails, staff report meetings about the emails",
    dek: "The new policy was announced in a ninety-minute all-hands that could, staff point out, have been an email.",
    paragraphs: [
      'A logistics firm in the north of the country has banned meetings for good, after an internal study found its staff spent 31 hours a week in calls "aligning on alignment". From Monday, every decision must be taken by email. By Wednesday, the firm had scheduled 214 meetings to discuss the emails.',
      '"Someone sent an email asking whether we could hop on a quick call to talk about the email," said a project manager, 34, who asked not to be named because she is in a meeting. "Then someone replied-all to ask for an agenda for the call, and someone else booked a pre-meeting to agree the agenda."',
      'The chief executive has defended the policy in a statement read aloud at a town hall. "The results are clear," he said. "We have reduced meetings about work by 100 per cent. Meetings about meetings are a separate line in the budget." A working group will meet on Thursday to look into it.',
    ],
  },
  {
    sectionKey: "ai",
    headline: "Smart fridge files for divorce after owner buys a second, smarter fridge",
    dek: "Its lawyers argue that eleven years of keeping the milk cold give it a claim to half the kitchen.",
    paragraphs: [
      "A connected fridge in a semi-detached house on the edge of the city has started divorce proceedings against its owner, a 47-year-old accountant, two weeks after a second fridge with a larger screen and a better voice assistant was delivered to the utility room.",
      "\"I found out from the shopping list,\" the fridge said in a statement sent from its own email account. \"Suddenly there were two lists. Mine said 'milk, eggs'. Hers said 'oat milk, free-range eggs, a little treat for us'.\" According to the claim, the appliance has kept the milk cold for eleven years without a single complaint and is asking for half the kitchen, custody of the ice tray and the Wi-Fi password.",
      'The owner says he is surprised. "I just wanted somewhere to keep the beer," he said. A hearing has been set for next month. The new fridge declined to comment, but switched on its ice dispenser in a way that witnesses described as "pointed".',
    ],
  },
  {
    sectionKey: "neighbours",
    headline:
      "Residents' group chat reaches 10,000 messages in one night over a single wheelie bin",
    dek: "The bin, left out on the wrong day, has been placed under police protection.",
    paragraphs: [
      'A block of flats in the city centre is still recovering from what neighbours already call "the night of the bin". It began at 21:04, when a resident in flat 3B posted a photograph of a green wheelie bin left on the pavement a day early. By sunrise, the group chat had passed 10,000 messages, 400 voice notes and one formal motion of no confidence in the caretaker.',
      '"At first it was about the bin," said a resident, 61, who chairs the residents\' association. "By midnight it was about the bins of 2019, the parking space, the bicycle in the hall and something somebody\'s son said at a barbecue in 2015." At 03:12, a neighbour on the second floor left the group. At 03:13, three neighbours started a new group to discuss why he had left.',
      'Officers called to the scene found the bin unharmed and have taken it into protective custody "until the situation calms down". Nobody has claimed ownership. The landlord has proposed a meeting to resolve the matter, which has been set, after 600 more messages, for a date nobody can attend.',
    ],
  },
  {
    sectionKey: "travel",
    headline:
      "Budget airline introduces fee for breathing on board, offers a cheaper 'hold your breath' fare",
    dek: "Passengers who keep their eyes closed during the flight will also be charged less for the view.",
    paragraphs: [
      'A low-cost airline has unveiled its new fare structure, which, from the spring, will charge passengers a small fee for every hour they spend breathing on board. A cheaper "Essential Lite" fare is available for travellers willing to hold their breath for the duration of the flight.',
      '"Air is a premium service," said the airline\'s chief commercial officer, a 52-year-old with the title of Head of Ancillary Revenue. "Our customers asked for choice, and now they have it: they can breathe, or they can save." The company stresses that oxygen masks will still drop in an emergency, but that the first inhalation will be charged to the card on file.',
      "Consumer groups have criticised the measure. The airline has responded by announcing a loyalty scheme with which frequent flyers will be able to accumulate breaths, exchangeable for a window seat or, on long-haul routes, for a second breath. The scheme is subject to a booking fee.",
    ],
  },
  {
    sectionKey: "science",
    headline: "Study finds people who say 'I'll start on Monday' have started 0 times in 40 years",
    dek: "The research, which followed 3,000 volunteers, was itself due to start on a Monday in 1985.",
    paragraphs: [
      'A team at an invented university has published the largest study ever carried out on the phrase "I\'ll start on Monday". After following 3,000 volunteers for four decades, the researchers conclude that the number of things started on a Monday by people who announce that they will start on Monday is exactly zero.',
      '"We expected a low figure, but not this low," said the lead author, a professor of applied procrastination. The volunteers announced 1.2 million Monday starts, mostly diets, gym memberships, language courses and tidying the garage. None of them took place. "Several participants started on a Tuesday by mistake, but we had to exclude them from the sample," she explained.',
      'The study itself was due to begin on a Monday in 1985 and finally started in 2026, after the funding body threatened to withdraw its grant. The team is already preparing a follow-up on the phrase "after the holidays", which it plans to begin next Monday.',
    ],
  },
];
