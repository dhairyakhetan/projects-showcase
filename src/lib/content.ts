/**
 * Every piece of personal content on the site lives here.
 *
 * Nothing else in the codebase hardcodes a name, a link, a date or a sentence
 * about you — components read from this file. Edit here, the whole site updates.
 *
 * ⚠️  Anything marked `// TODO` is a guess or a gap waiting on the real thing.
 * Search this file for "TODO" to find them all.
 */

export const GITHUB_USERNAME = "dhairyakhetan";

/** The production address — link previews, the sitemap and robots.txt build on it. */
export const SITE_URL = "https://dhairyakhetan.vercel.app";

/** This site's own code — the status bar's "view source". */
export const SITE_SOURCE = "https://github.com/dhairyakhetan/projects-showcase";

/** Used by the featured card and the About page, so a move is one edit. */
const TERRANOTES_URL = "https://terranotes-aq.vercel.app";

export const identity = {
  name: "Dhairya Khetan",
  handle: "dhairyakhetan",
  /** <title> and link previews. */
  tagline: "Class 11, preparing for JEE, building things in between",
  blurb:
    "Class 11 student in India, preparing for JEE. I learn to code the fun way — by " +
    "building things in my free time and putting them on the internet.",
} as const;

export const home = {
  greeting: "hello, world — i'm",
  /** Typed out after "I build", one at a time. */
  typed: [
    "websites",
    "side projects",
    "things between mock tests",
    "stuff I want to exist",
    "my place on the internet",
  ],
} as const;

export const about = {
  /** Two lines; the second is set in the accent italic. */
  heading: ["A student first.", "A programmer", "every other hour."],

  modes: {
    jee:
      "I'm in Class 11 with Physics, Chemistry and Maths, and most of my day belongs to JEE " +
      "prep — problem sets, mock tests and the occasional long argument with rotational " +
      "mechanics. It teaches me the thing coding needs most: sitting with a hard problem " +
      "until it gives in.",
    code:
      "When the books close, the editor opens. I don't have a stack of official projects " +
      "yet — I learn by building small sites and experiments, breaking them, and fixing " +
      "them. The one I'm proudest of is TerraNotes, the online magazine of a Kolkata NGO, " +
      "where I'm the tech lead and built the site end to end.",
  },

  /** Any file in `public/`. Missing means initials, not a broken image. */
  portrait: "/me.webp",
  portraitAlt: "Dhairya Khetan",

  /** The fact list beside the photo on the About page. */
  facts: {
    based: "India",
    grade: 11,
    preparingFor: "JEE",
    writes: ["HTML", "Python"],
    learning: ["C++", "JavaScript"],
    status: "figuring it out",
  },
} as const;

export interface QualificationEntry {
  year: string;
  title: string;
  status: string;
  detail: string;
  tags: string[];
}

export const qualification = {
  /** Newest first. The first entry is open when the page loads. */
  entries: [
    {
      year: "2028 · upcoming",
      title: "JEE Main & Advanced",
      status: "in prep",
      detail:
        "The main quest. Physics, Chemistry and Maths, every single day — mock tests, " +
        "error logs, repeat.", // TODO add the target college / branch if you want it public
      tags: ["physics", "chemistry", "maths"],
    },
    {
      year: "2026 — now",
      title: "Class 11 · PCM",
      status: "ongoing",
      detail:
        "Science stream with Physics, Chemistry and Maths, running alongside JEE " +
        "preparation.", // TODO school name and board
      tags: ["science stream", "pcm"],
    },
    {
      year: "2026 — now",
      title: "TerraNotes · tech lead",
      status: "live",
      detail:
        "Tech lead for the online magazine of Aquaterra, a Kolkata NGO with more than 1,300 " +
        "members. I built the site end to end — concept, design system and code — and " +
        "Edition 01 went live in September 2026.",
      tags: ["tech lead", "design system", "react"],
    },
    {
      year: "always · self-taught",
      title: "Programming",
      status: "learning",
      detail:
        "No course certificate here — just docs, videos and breaking things until they " +
        "work. I learn by shipping sites, and TerraNotes is the proof.",
      tags: ["html", "python", "c++ · learning", "javascript · learning"],
    },
    {
      year: "2026",
      title: "Class 10",
      status: "completed",
      detail: "Board exams, done. Next stop: the science stream.", // TODO school, board, score
      tags: ["boards"],
    },
  ] as QualificationEntry[],

  /**
   * The road from Class 10 to JEE, drawn across the top of the page. `now` is
   * placed by today's date between `from` and `to`; each stop opens the entry
   * with that title.
   */
  track: {
    from: "2026-01-01",
    to: "2028-01-01",
    stops: [
      { at: "from", label: "2026", short: "Class 10", entry: "Class 10" },
      { at: "now", label: "now", short: "Class 11", entry: "Class 11 · PCM" },
      { at: "to", label: "2028", short: "JEE", entry: "JEE Main & Advanced" },
    ],
  },
} as const;

export const contact = {
  intro:
    "Want to build something together, have feedback on a project, or just want to say " +
    "hi? I reply after homework — usually.",
  email: "dhairyaplayz97@gmail.com",

  /**
   * Where the Contact form's message goes, as a wa.me number (91 = India). Never
   * printed on the page; it only builds the link the form opens.
   */
  whatsapp: "919875638300",

  /**
   * `note` says what the platform is FOR — never the handle. On a page with my
   * name at the top, printing "@dhairyakhetan" four times says nothing.
   */
  links: [
    {
      label: "github",
      note: "everything on this site comes from here",
      href: "https://github.com/dhairyakhetan",
    },
    {
      label: "linkedin",
      note: "the one with a collar on",
      href: "https://www.linkedin.com/in/dhairya-khetan-aa6392364/",
    },
    {
      label: "leetcode",
      note: "very much a beginner, not hiding it",
      href: "https://leetcode.com/u/anWtedW7Hw/",
    },
    {
      label: "instagram",
      note: "proof I occasionally leave the editor",
      href: "https://instagram.com/dhairyakhetan",
    },
  ],
} as const;

/**
 * The Play page. Each game is its own page on this site; `image` is a real
 * screenshot of it (public/play/). The first one gets the wide card.
 */
export const games = {
  intro: "Built for fun, between mock tests. They run in the browser, on a laptop or a phone.",
  list: [
    {
      href: "/blackjack",
      title: "Blackjack",
      kind: "solo or two players",
      blurb:
        "Blackjack against the dealer, with the odds worked out properly. It started as my " +
        "Python game and I ported it to JavaScript. Play on your own, or online with a " +
        "friend: one of you deals, the other plays.",
      meta: ["works offline", "online with a friend"],
      image: "/play/blackjack.webp",
      imageAlt: "A blackjack table: the dealer shows a seven, the player holds a queen and a jack",
    },
    {
      href: "/poker",
      title: "Poker",
      kind: "up to six players",
      blurb:
        "Texas Hold'em with friends or bots. Send a four-letter table code to invite people. " +
        "The bots keep track of how you play and will call your bluffs.",
      meta: ["play money only", "bots or friends"],
      image: "/play/poker.webp",
      imageAlt: "A poker table with five cards on the board and three bots around it",
    },
    {
      href: "/blockgame",
      title: "Blocks",
      kind: "one player",
      blurb:
        "An 8×8 block puzzle. Drag pieces onto the board and clear full rows and columns. " +
        "Three modes: Normal, Rigged and Satisfying.",
      meta: ["works offline"],
      image: "/play/blocks.webp",
      imageAlt: "An 8×8 board half full of bright blocks, with the score at 57",
    },
  ],
} as const;

export const projects = {
  /**
   * Hand-picked, hand-written, and rendered without touching the worker — the
   * Projects page makes no network call until someone asks for the full list.
   *
   * `name` must match the GitHub repo exactly: it builds the source link and,
   * when `image` is null, the thumbnail (GitHub's own repo preview, which is a
   * plain image URL and costs no API call).
   *
   * `tech` are slugs from src/lib/tech.ts — an unknown slug still renders, just
   * without a colour.
   */
  featured: [
    {
      name: "terranotes",
      title: "TerraNotes",
      /** Shown under the title on the card. */
      subtitle: "A digital magazine for Aquaterra",
      kind: "tech lead · 2026",
      blurb:
        "The monthly online magazine of Aquaterra, a Kolkata NGO with more than 1,300 " +
        "members, run by its Digital Magazine department. I led the tech side and built " +
        "the site end to end — the concept, the design system and every line of code. The " +
        "idea was to make reading feel like walking past a corkboard, not scrolling a blog.",
      outcome:
        "Edition 01 went live in September 2026 with six pieces from the writing team " +
        "and profiles for 18 team members.",
      tech: ["react", "vite", "canvas"],
      /** No public repo — the card links to the live site only. */
      repo: null as string | null,
      homepage: TERRANOTES_URL as string | null,
      /** A finished image of my own, always in full colour — unlike GitHub's muted previews. */
      image: "/terranotes.webp" as string | null,
      imageAlt: "TerraNotes on a laptop and a phone" as string | null,
      /**
       * Set for a mockup: it's shown whole on this background instead of filling
       * the frame. Match it to the image's own edges. Leave null for a scene,
       * which can be cropped at the edges.
       */
      imageBackground: "#f4ede1" as string | null,
      /** For a scene: the part to keep (CSS object-position) when the frame crops it. */
      imagePosition: null as string | null,
    },
    {
      name: "archer-mrsi",
      title: "Archer MRSI",
      subtitle: "Artillery physics, solved live in the browser",
      kind: "solo project · 2026",
      blurb:
        "A 3-D simulation of the Archer 155\u00a0mm howitzer doing MRSI: firing up to six shells " +
        "on different arcs so they all land at the same moment. I built the physics from BAE " +
        "Systems’ published figures: propellant burn for every charge, a 3-D flight path " +
        "through real air, wind and the Earth’s rotation, and a fire-control solver that times " +
        "each shot around the autoloader. Nothing is pre-recorded. Change the range and it " +
        "works out the whole mission again, down to the synthesised sound of every blast.",
      outcome:
        "At 15\u00a0km it fires six rounds over 66 seconds. The first is lobbed at 67° and flies " +
        "for 92 seconds, the last leaves under 10° and flies for 26, and all six land within " +
        "a fraction of a second.",
      tech: ["threejs", "webaudio", "canvas"],
      repo: null,
      homepage: "/archer-mrsi",
      image: "/archer-mrsi.webp",
      imageAlt:
        "A dusk render of the Archer howitzer firing, with six glowing shell trajectories " +
        "arcing to a single target on the horizon.",
      imageBackground: null,
      // Keeps the howitzer on the left and the impact on the right in a tall frame;
      // a wide one crops only the bottom, never the arcs at the top.
      imagePosition: "23% 0%",
    },
    {
      name: "lunadine",
      title: "Luna Dine",
      subtitle: "A moonlit website for a restaurant in Howrah",
      kind: "website · 2026",
      blurb:
        "The website for Luna Dine, a new multicuisine restaurant on Salkia School Road in " +
        "Howrah: Chinese, tandoor, Bengali, Thai and Korean under one roof. Two pages: a home " +
        "page that walks you through the room under a starry sky, and the full menu, which is " +
        "what the QR code on every table opens. The owner asked for fast, smooth and " +
        "impressive, so both pages are pre-built, and the menu switches between veg and " +
        "non-veg without losing your place.",
      outcome: "244 dishes in 16 sections, one scan away from every table.",
      tech: ["nextjs", "react", "typescript"],
      repo: null,
      homepage: "https://luna-dine.vercel.app",
      // Its own share image, recomposed square so the card's frame keeps both
      // the logo and the lit arch.
      image: "/luna-dine.webp",
      imageAlt:
        "The Luna Dine logo and its cuisines on a starry night sky, above a gold arch " +
        "framing the restaurant's painted Pichwai walls, with a full moon beside it.",
      imageBackground: null,
      imagePosition: "50% 40%",
    },
  ],

  /** Never shown in the full list either, by exact repo name. */
  exclude: ["projects-showcase", "Wisdom-Woods"] as string[], // TODO add any others

  /**
   * The older repos, written out by hand and pinned first in the full list,
   * in this order. When the worker can't be reached these are the list — real
   * work, just not all of it.
   * `name` must match the GitHub repo exactly.
   */
  older: [
    {
      name: "shoppy",
      description: "A storefront for my mum's Tanjore art.",
      homepage: null, // TODO live URL
    },
    {
      name: "omrakhi",
      description: "The site for my dad's business, Om Rakhi Udyog. Still a work in progress.",
      homepage: "https://omrakhi.vercel.app",
    },
    {
      name: "GOAT-GPT",
      description: "An AI that answers Messi and Ronaldo questions from their actual stats.",
      homepage: null,
    },
    {
      name: "mcu-watchlist",
      description: "Every Marvel release since Phase 1, in release or chronological order.",
      homepage: null, // TODO live URL
    },
  ] as { name: string; description: string; homepage: string | null }[],
} as const;

/**
 * Order drives the tabs and the ⌘K palette. `file` is the code tag beside each name.
 * `description` is what search results and link previews show for the page.
 */
export const panels = [
  { id: "home", label: "Home", file: "home.js", description: identity.blurb },
  {
    id: "about",
    label: "About",
    file: "about.md",
    description:
      "A student first, a programmer every other hour. Class 11 in India, preparing for JEE. " +
      "I know HTML and Python, and I'm learning C++ and JavaScript.",
  },
  {
    id: "qualification",
    label: "Qualification",
    file: "qualification.json",
    description:
      "Where I'm at: JEE Main & Advanced in 2028, Class 11 with Physics, Chemistry and Maths, " +
      "tech lead at TerraNotes, and programming I taught myself.",
  },
  {
    id: "projects",
    label: "Projects",
    file: "projects/",
    description:
      "Things I've made: TerraNotes, the online magazine of a Kolkata NGO where I'm tech lead, " +
      "Archer MRSI, an artillery simulation in the browser, and everything else on GitHub.",
  },
  {
    id: "contact",
    label: "Contact",
    file: "contact.sh",
    description:
      "Email, GitHub, LinkedIn, LeetCode and Instagram — or send a quick message. I reply " +
      "after homework, usually.",
  },
  {
    id: "play",
    label: "Play",
    file: "play/",
    description:
      "Games I built for fun: blackjack against the dealer or a friend, Texas Hold'em with " +
      "friends or bots, and an 8×8 block puzzle. They run in the browser, laptop or phone.",
  },
] as const;

export type PanelId = (typeof panels)[number]["id"];
