// Every number of the sudo console's usage limit, in one place, to be tuned. The model and the reasons are in docs/TOKENS.md.
// Unit: points. The meter shows only a percentage; no point count is ever put on screen.

/** The usage meter in the console. false: keep the warnings and the limit, hide the bar. */
export const TOKEN_METER_VISIBLE: boolean = true

export const TOKENS = {
  /** First ever visit. */
  START: 70,
  /** Nothing can take the balance above this. */
  CAP: 100,
  /** Passive refill, by the wall clock (so it works with the tab closed): CAP points in this long. */
  REFILL_MS: 24 * 60 * 60 * 1000,
  /** On the first visit of a later day. */
  DAILY_WELCOME: 10,

  /** Earned by really using the site. A "first" pays once per thing, ever. */
  EARN: {
    project: 12, // first time each project page is opened
    section: 4, // first visit to each section (by its link, or the first click inside it; never by scrolling)
    control: 4, // first use of each tab, filter or gallery
    achievement: 10, // each new achievement
    word: 6, // first time each hidden word is typed straight on the page
    /** Opening something already seen. */
    repeat: 0.5,
    /** The most that repeats can add, in points. */
    repeatPerMinute: 3,
    repeatPerVisit: 15,
  },

  /** What console actions cost, by tier (secretsRegistry.ts, tokenTier). */
  TIER: {
    free: 0, // clear, exit, Escape, the close button, and contact details: always allowed, even at zero
    builtin: 0.5, // ls, cd, pwd, whoami, cat <file>, echo, date, uname, which, history, man, help, and the other command replies
    wrong: 1, // a word that is not a command: guessing is how the hidden words could be brute-forced
    cheap: 3, // small effects and the kill commands
    estop: 2, // earned the hard way, so it stays cheap
    expensive: 12, // a takeover with no price of its own below
  },

  /** Takeovers and other effects with a price of their own, by gag (the one that actually runs: Remix may deal another). */
  EFFECT: {
    flood: 12, // coffee
    rick: 14,
    omae: 12,
    cat: 12,
    summon: 10, // the portrait
    cookie: 10,
    moon: 12,
    wipe: 14,
    sandwich: 10,
  } as Record<string, number>,

  /**
   * An effect is paid in equal installments: the first as it starts, the rest this long after (ms). If the next one cannot be paid,
   * the effect stops there. An effect with no entry is paid at once and never stopped.
   */
  STAGES_AT: {
    flood: [1600, 3200],
    rick: [5000, 10000],
    omae: [5000, 10000],
    cat: [5000, 10000],
    summon: [2500, 5000],
    cookie: [4000],
    moon: [1500, 3000],
    wipe: [1300, 2600], // both before the pieces fall (3.1 s)
  } as Record<string, number[]>,

  /** Commands in quick succession cost more: each paid one multiplies the next one's price by this ... */
  ESCALATE: 1.25,
  /** ... up to this ... */
  ESCALATE_MAX: 2,
  /** ... and the multiplier falls by this much ... */
  ESCALATE_DECAY: 0.1,
  /** ... for every this long without a paid command. */
  ESCALATE_DECAY_EVERY_MS: 30_000,

  /** Warnings, as percent used. Each is given once until the balance is back under `rearm`. */
  WARN: { gentle: 80, firm: 95, limit: 100, rearm: 70 },
  /** This many refusals in a row at zero, and the console closes itself. */
  REFUSALS_THEN_CLOSE: 8,
} as const

/** Below this nothing that costs anything can be paid: the limit is reached. */
export const MIN_PAID = TOKENS.TIER.builtin
