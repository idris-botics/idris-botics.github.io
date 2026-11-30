// Lazy chunk: loaded ONLY after the CHAOS button is pressed (Calm downloads none of this).
// Every gag is registered through the scheduler (guide §22.8) and can be disabled in config.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Matter from 'matter-js'
import HintBot from './HintBot'
import CornerMenu from './CornerMenu'
import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource/m-plus-rounded-1c/japanese-500.css'
import './chaos.css'
import { chaosConfig, HOST_THIRD_PARTY_CLIPS, type GagId } from './config'
import { Scheduler, type Tier } from './scheduler'
import { caption } from './captions'
import { subscribe } from '../bus'
import Coffee from './Coffee'
import Narrators from './Narrators'
import WorkAwards from './WorkAwards'
import { hitStop } from './juice'
import { tidyThen } from '../lib/tidy'
import Ending from './Ending'
import { hintTier, isHelped } from './hintsStore'
import { earnedHere, foundIds, recordAchievement, resetProgress, subscribeProgress } from './achievementsStore'
import { X, Lock } from 'lucide-react'
import { angerBeep, fall, impact, isMuted, onMuteChange, setVoiceMood, sfx, startConstruction, stopTalking, talk } from './sfx'
import { resumeCaffeine, useCaffeine } from './caffeine'
import cafLines from '../content/jokes/caffeine.json'
import MuteButton from './MuteButton'
import { useStore } from '../store'
import { breakName, isBroken, reassembleName } from './nameBreak'
import { MAX_EVENTS, newInterval, repeatDue, watchPage, type ActiveClock } from './activeTime'
import Scout, { type Pose } from '../Scout'
import Bugs from './Bugs'
import Conjure from './Conjure'
import Clip from './Clip'
import { Countdown } from './Countdown'
import RemixFlush from './RemixFlush'
import { bumpRemixRuns, endsWithWord, makeRemixMap, remixEnabled, remixRuns, remixUnlocked, setRemix, unlockRemix, type RemixWord } from './remix'
import CommandBox from './CommandBox'
import { ACH_NAMES, foundFor, totalFor } from './secretsRegistry'
import { useKeyboardDevice } from './device'
import { resetSudoRun } from './sudo/state'
import sudoText from '../content/jokes/sudo.json'
import Wipe from './Wipe'
import { onAward } from './awardChannel'
import { unloadWhenGone } from './unload'
import { isAway, onPresence } from './presence'
import { setDealer, useGag, type AbortWhy } from './gags'
import { escapeInterval, escapeNow, escapeTimeout } from './escapeClock'
import { ownerTools, sudoOn } from '../lab'
import { wordCounts } from './words'
import { followRobot } from './bubbleFollow'
import { issueWish, loadWish, subscribeWish, wishPending } from './wish/voucher'
import { WISH_TEXT } from './wish/text'
import { hasPlayingVideo } from './videoPlayback'

const on = (g: GagId) => chaosConfig.gags[g]
/** Anything that covers the pet robot: a line meant to be seen waits until all of these have gone. */
const COVERED = '.clip, .rick, .cena, .omae, .summon, .coffee-flood, .coffee-brew, .remix-flush, .pile-note, .wait-note, .blank-site, .wipe, .sudo-win, .sudo-reveal, .wish'
const ROOT_CAPTIONS = sudoText.rootCaptions as unknown as Record<string, { en: string; ja: string }>
/** The scroll goals for the roll and the jumpscare were set for a page of about 9000 px; the redesigned page is much shorter, so they shrink with it (never below a quarter). */
const pageScale = () => Math.max(0.25, Math.min(1, (document.documentElement.scrollHeight - innerHeight) / 9000))
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const SIM_EVENTS = new Set(['p2a', 'p2b', 'p2c', 'p3', 'p5', 'p6a', 'p6b', 'p8a', 'p8d', 'p8e', 'p9a', 'p9b'])
const FLYERS = ['🚀', '🛸', '☄️', '🛰️']
const ACH = ACH_NAMES // achievements come from the secrets registry (secretsRegistry.ts)
const RICK_AGAIN: { en: string; ja: string }[] = [
  { en: 'You stayed. So did the song.', ja: 'あなたが残ったので、あの曲も残りました。' },
  { en: 'Did you really think it was only once?', ja: '1回だけだと思っていましたか？' },
  { en: 'I tried to stop it. I did not try very hard.', ja: '止めようとしました。あまり本気ではありませんでしたが。' },
]
const CENA_AGAIN: { en: string; ja: string }[] = [
  { en: 'You cannot see me. Still true.', ja: '見えません。今回もです。' },
  { en: 'I told you he would be back.', ja: '戻ってくると言ったでしょう。' },
  { en: 'Every few minutes. It is a schedule. Please do not tell Idris.', ja: '数分おきです。予定です。Idrisには内緒で。' },
]
const GUILT: { en: string; ja: string }[] = [
  { en: 'That was Captain Pip. He had a family, a goldfish, and a lifelong dream of reaching the Moon. He was nearly there.', ja: 'あれはピップ船長でした。家族も金魚もいて、月に行くのが夢でした。もう少しだったのに。' },
  { en: 'It was only on its way to a birthday party. There was a cake. The cake is now alone.', ja: 'ただ誕生日パーティーに向かっていただけなのに。ケーキは、今ひとりぼっちです。' },
  { en: 'Its mother waved goodbye this morning. Someone has to call her now, and it is going to be you.', ja: '今朝、お母さんが手を振って見送ったのに。これから電話するのは、あなたです。' },
  { en: 'It only wanted to say hello. It practised the whole way here. You did not even wave back.', ja: 'ただ挨拶したかっただけなのに。ここまでずっと練習してきたのに。あなたは手も振り返しませんでした。' },
  { en: 'Three crew members, one plant, and a very small flag. All gone. I hope the click was worth it.', ja: '乗員3名、植木鉢1つ、小さな旗1本。すべて失われました。そのクリック、価値はありましたか。' },
]
/** One short comment per section, shown only after the reader has been in that section for a moment. `slot` (from the joke workbook) wins if Idris has chosen one. */
const SECTION_NOTES: Record<string, { slot?: string; en: string; ja: string; alt?: { en: string; ja: string } }> = {
  pid: { en: 'The servo is thinking. Slowly. Give it a gain or two.', ja: 'サーボは考え中です。ゆっくりと。ゲインを少し足してあげてください。', alt: { en: 'Tuning manually is a hobby. Tuning by search is a project.', ja: '手でゲインを合わせるのは趣味。探索で合わせるのはプロジェクトです。' } },
  swarm: { en: 'No leader in this one. Which is also how some group projects feel.', ja: 'このスウォームにはリーダーがいません。グループ課題みたいですね。', alt: { en: 'Three small robots, zero managers.', ja: '小さなロボット3台、上司はゼロ。' } },
  net: { en: 'Yes, it catches space junk. No, nobody has sent an invoice.', ja: '宇宙ゴミを捕まえます。請求書はまだ誰も送っていません。', alt: { en: 'Capture rate is high. Paperwork is still pending.', ja: '捕獲率は高めです。書類はまだ保留中です。' } },
  abb: { slot: 'p10', en: 'The arm is practising its handshake.', ja: 'アームは握手の練習中です。', alt: { en: 'An industrial arm, a bin of parts, and a lot of patience.', ja: '産業用アームと部品の山、そして大量の忍耐。' } },
  cpu8: { en: 'Eight bits. Every wire placed one at a time, and the flicker was one of them.', ja: '8ビット。配線はすべて手作業で、チラつきの犯人もその中の1本でした。', alt: { en: 'It computes. Slowly. On wires placed one at a time.', ja: '計算します。ゆっくりと。手配線で。' } },
  robodog: { en: 'Four legs, two eyes, still no fur.', ja: '脚4本、目2つ。それでも毛はありません。', alt: { en: 'It has eyes now. It is judging you.', ja: '目がつきました。あなたを見ています。' } },
  spider: { en: 'Eight servos, four legs, zero patience for carpets.', ja: 'サーボ8個、脚4本。絨毯は苦手です。', alt: { en: 'Eight servos. Perfectly balanced, as all things should not be.', ja: 'サーボは8個。バランスは完璧、のはずです。' } },
  vehicles: { en: 'Bluetooth connects when it feels like it. Be patient.', ja: 'Bluetoothは気が向いたときに繋がります。気長にどうぞ。', alt: { en: 'Four wheels, two tracks, and one stubborn Bluetooth link.', ja: '四輪、二本のキャタピラ、そして頑固なBluetooth。' } },
  pipe: { en: 'Somewhere in this pipe a leak is hiding. Do not tell it I said so.', ja: 'このパイプのどこかに漏れが隠れています。私が言ったとは内緒で。', alt: { en: 'The leak is somewhere in here. The pipe is not telling.', ja: '漏れはこのどこかに。パイプは黙秘中です。' } },
  stepscribe: { en: 'A tool that explains CAD so nobody has to. Lazy, but in a clever way.', ja: 'CADを説明してくれるツール。怠け者の発明ですが、賢い怠け方です。', alt: { en: 'CAD, explained in plain text.', ja: 'CADを、ふつうの文章で説明します。' } },
  subtlebotic: { en: 'This is where the textbook boost converter met reality.', ja: '教科書の昇圧コンバータが、現実と出会った場所です。', alt: { en: 'Datasheets promise. Boards decide.', ja: 'データシートは約束し、基板が決めます。' } },
}
const MAD: { en: string; ja: string }[] = [
  { en: 'Hi.', ja: 'やあ。' },
  { en: 'Please stop.', ja: 'やめてください。' },
  { en: 'That tickles. (It does not.)', ja: 'くすぐったい。（嘘です）' },
  { en: 'I am working.', ja: '仕事中です。' },
  { en: 'Hey!', ja: 'ちょっと！' },
  { en: 'I said hey.', ja: 'ちょっとって言いましたよ。' },
  { en: 'I have feelings. Mostly voltage.', ja: '感情があります。ほぼ電圧ですが。' },
  { en: 'Stop poking the robot.', ja: 'ロボットをつつかないで。' },
  { en: 'I will count to ten.', ja: '10まで数えます。' },
  { en: 'TEN.', ja: '10。' },
  { en: 'I am getting angry.', ja: '怒りますよ。' },
  { en: 'Really?!', ja: 'ほんとに？！' },
  { en: 'This is your final warning.', ja: 'これが最後の警告です。' },
  { en: 'I AM DONE.', ja: 'もう限界です。' },
]
const PILE_NOTES: { en: string; ja: string }[] = [
  {
    en: 'Now look at what you did. I spent hours attaching every single thing on this page, and now I will have to attach it all over again. Close this and I will start putting it back. Slowly.',
    ja: 'ほら、何をしてくれたのか見てください。このページのすべてを何時間もかけて取り付けたのに、また一からやり直しです。これを閉じたら、ゆっくり元に戻していきます。',
  },
  {
    en: 'Again?! I had only just finished putting everything back. Every heading, every picture, every button, and you sent it all up to the ceiling. I trusted you. I am not even angry, I am just so disappointed. Close this and I will start over, slowly, and I will not be happy about it.',
    ja: 'またですか？！ やっとすべてを元に戻し終えたところだったのに。見出しも、写真も、ボタンも、全部天井に飛ばして。信じていたのに。怒っているというより、ただただ、がっかりです。これを閉じたら、また最初からやり直します。ゆっくりと、不満を抱えたまま。',
  },
]
const TAUNTS: { en: string; ja: string }[] = [
  { en: 'Can’t catch me!', ja: '捕まえられないよ！' },
  { en: 'Too slow.', ja: '遅いなあ。' },
  { en: 'Nope!', ja: 'ざんねん！' },
  { en: 'Over here!', ja: 'こっちだよ！' },
  { en: 'Nice try.', ja: 'おしい！' },
  { en: 'Missed me!', ja: 'はずれ！' },
  { en: 'Is that all you have?', ja: 'それだけ？' },
]
/** What the page says while it is being fixed: the first time, and the second time. */
const FIX_NOTES: { en: string; ja: string }[] = [
  { en: 'The site is being fixed because you broke it. Please do not do it again.', ja: 'サイトを修理しています。あなたが壊したからです。もう二度としないでください。' },
  { en: 'The site is being fixed AGAIN, because you broke it AGAIN. I did say do not do it again. There will not be a third time. Probably.', ja: 'サイトをまた修理しています。あなたがまた壊したからです。二度としないでと言いましたよね。三回目はありません。たぶん。' },
]
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']

type Stamp = { id: number; x: number; y: number; text: string }

// One scheduler per page load so dismissals and play caps persist across Restore order and CHAOS again.
const shared = new Scheduler(() => performance.now())

export default function Chaos() {
  const lang = useStore((s) => s.lang)
  const langRef = useRef(lang)
  langRef.current = lang
  const setMode = useStore((s) => s.setMode)
  const sched = useRef<Scheduler | null>(shared)
  // the Moon: press 1 = everything falls down, press 2 = everything falls up, press 3 = a song
  const [moonCount, setMoonCount] = useState(0)
  const moonId = useRef('moon0')
  const [fly, setFly] = useState<string | null>(null)
  const [flyPath, setFlyPath] = useState<React.CSSProperties>({})
  const [toast, setToast] = useState<string | null>(null)
  const [stamps, setStamps] = useState<Stamp[]>([])
  const [intro, setIntro] = useState(true)
  const [pile, setPile] = useState(false)
  const [cookie, setCookie] = useState(false)
  type Crumb = { id: number; x: number; y: number; s: number; r: number; d: number; dl: number }
  const [storm, setStorm] = useState<Crumb[] | null>(null) // clicking Eat it fills the screen with cookies
  // The banner waits for a deliberate "Eat it" click before the robot starts its feast.
  const [feast, setFeast] = useState(false)
  const feastRef = useRef(false)
  useEffect(() => { feastRef.current = feast }, [feast])
  const feastTimers = useRef<number[]>([])
  useEffect(() => () => feastTimers.current.forEach(clearTimeout), [])
  const startCookie = useCallback(() => { setBites(0); setCookie(true) }, [])
  const [bites, setBites] = useState(0) // 0 to 10: a pile of ten cookies next to the pet robot is eaten one chomp at a time; the banner cookie gets a bite every second chomp
  const [finale, setFinale] = useState(false)
  const [roll, setRoll] = useState(false)
  const [progress, setProgress] = useState(0)
  const [nap, setNap] = useState(false)
  // progress lasts: it is kept on this device across refreshes, exits and updates (see achievementsStore)
  const [ach, setAch] = useState<string[]>(() => foundIds())
  const [achOpen, setAchOpen] = useState(false)
  // the achievements list also closes when the reader presses anywhere else on the screen (the button itself still toggles it)
  useEffect(() => {
    if (!achOpen) return
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.ach')) setAchOpen(false) }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [achOpen])
  const [rattle, setRattle] = useState(false) // the locked Moon button shakes when it is pressed
  const [reshow, setReshow] = useState(false) // and its tag shows again for a while (it fades by itself)
  // Remix (remix.ts): after every achievement, the hidden words and the random interruptions are shuffled. It is dealt again each Chaos visit.
  const [remix, setRemixState] = useState(() => remixEnabled())
  const remixRef = useRef(remix)
  useEffect(() => { remixRef.current = remix }, [remix])
  const remixMap = useRef(makeRemixMap())
  useEffect(() => setDealer((w) => (remixRef.current && w in remixMap.current ? remixMap.current[w as RemixWord] : w)), [])
  const awarded = useRef(new Set<string>(ach.filter(earnedHere))) // one carried in by a save code can still be done here
  // progress changed from outside this component (read back from IndexedDB, restored from a save code, or a finished run reset it)
  useEffect(() => {
    const sync = () => { const ids = foundIds(); awarded.current = new Set(ids.filter(earnedHere)); setAch(ids) }
    sync()
    return subscribeProgress(sync)
  }, [])
  const award = useCallback((id: string) => {
    if (awarded.current.has(id) || !(id in ACH)) return
    awarded.current.add(id)
    hitStop(40)
    dispatchEvent(new CustomEvent('portfolio:scout', { detail: 'happy' }))
    recordAchievement(id, hintTier(id))
    setAch(foundIds())
    setTimeout(() => sfx('chime'), 350)
  }, [])
  // Test builds only (npm run dev, npm run build:e2e): ?e2e=1 lets a test award achievements directly. The condition is a build-time constant, so
  // the published site does not even contain this code (scripts/check-no-test-hooks.mjs fails the build if it ever does).
  useEffect(() => {
    if (!(import.meta.env.DEV || import.meta.env.MODE === 'e2e') || !new URLSearchParams(location.search).has('e2e')) return
    const w = window as unknown as { __award?: (id: string) => void }
    w.__award = award
    return () => { delete w.__award }
  }, [award])
  const [bubble, setBubble] = useState<string | null>(null)
  const [rick, setRick] = useState(false)
  const [boom, setBoom] = useState<{ id: number; x: number; y: number } | null>(null)
  const [crash, setCrash] = useState<{ id: number; x: number; y: number; emoji: string; dy: number } | null>(null)
  const dock = useRef<HTMLDivElement>(null)
  const [anger, setAnger] = useState(0)
  const prevP = useRef(0)
  const calmDown = useRef(0)
  const bubbleTimer = useRef(0)
  const setEvicted = useStore((s) => s.setEvicted)
  const [omae, setOmae] = useState(0)
  const [omaeClip, setOmaeClip] = useState(false)
  const [coffee, setCoffee] = useState<{ n: number; root?: boolean }>({ n: 0 }) // each "coffee" typed (or run from the command box) bumps n
  // what sudo adds (the root versions): a bigger Rick roll, a shower of NANI, cat ears, one more line on the Moon's note, the pretend wipe
  const [rickBig, setRickBig] = useState(false)
  const [nani, setNani] = useState(false)
  const [catEars, setCatEars] = useState(false)
  const [wipe, setWipe] = useState(false)
  const [rootMoon, setRootMoon] = useState(false)
  const rootTimers = useRef<number[]>([])
  // the timers of each gag that can be stopped (gags.ts): its abort cancels them, so nothing comes back a second later
  const gagTimers = useRef<Record<'rick' | 'cena' | 'omae' | 'cookie', number[]>>({ rick: [], cena: [], omae: [], cookie: [] })
  const gagLater = useCallback((g: 'rick' | 'cena' | 'omae' | 'cookie', ms: number, f: () => void) => { gagTimers.current[g].push(window.setTimeout(f, ms)) }, [])
  const dropTimers = useCallback((g: 'rick' | 'cena' | 'omae' | 'cookie') => { gagTimers.current[g].forEach(clearTimeout); gagTimers.current[g] = [] }, [])
  useEffect(() => () => { for (const list of Object.values(gagTimers.current)) list.forEach(clearTimeout) }, [])
  const [rickPending, setRickPending] = useState(false) // on its way: the shake, or sudo's two barrel rolls
  const spinStop = useRef<(() => void) | null>(null)
  const omaeShowing = useRef(false)
  useEffect(() => () => rootTimers.current.forEach(clearTimeout), [])
  // touch-only devices keep the 23 they always had; with a keyboard the sudo achievements count too
  const keyboard = useKeyboardDevice()
  const total = totalFor(keyboard)
  const mine = useMemo(() => foundFor(ach, keyboard), [ach, keyboard])
  const [cena, setCena] = useState(0)
  const [pileStage, setPileStage] = useState(0)
  const [restoring, setRestoring] = useState(false) // the page is still being put back: no second press yet
  const restoreTimer = useRef<() => void>(() => {})
  const goingBack = useRef<(() => void) | null>(null) // finishes the Moon's slow way back at once
  const stopWork = useRef<(() => void) | null>(null)
  useEffect(() => () => { stopWork.current?.() }, [])
  const [count, setCount] = useState(10) // the "you have to wait" countdown: starts at 10 and does not stop at 0
  const [forgot, setForgot] = useState(false) // second press only: the count stops at 2, loses its place, and starts again from 10
  const pileStageRef = useRef(0)
  useEffect(() => {
    if (!restoring) return
    if (pileStageRef.current !== 1) return escapeInterval(() => setCount((c) => (c <= -10 ? c : c - 1)), 1000)
    let stop = () => {}, wait = () => {}
    const down = (stopAt: number, then?: () => void) => {
      stop = escapeInterval(() => setCount((c) => {
        if (c - 1 <= stopAt) { stop(); if (then) then() }
        return Math.max(stopAt, c - 1)
      }), 1000)
    }
    down(2, () => {
      setForgot(true)
      wait = escapeTimeout(() => { setForgot(false); setCount(10); down(0) }, 3000)
    })
    return () => { stop(); wait(); setForgot(false) }
  }, [restoring])
  // the pet robot is caffeinated for about 90 s after a coffee run (more if run again), then crashes: see caffeine.ts
  const caf = useCaffeine()
  useEffect(() => { resumeCaffeine() }, [])
  useEffect(() => { setVoiceMood(caf === 'wired' ? 'caffeinated' : caf === 'crashed' ? 'crashed' : 'normal'); return () => setVoiceMood('normal') }, [caf])
  const [bow, setBow] = useState(false)
  useEffect(() => { let t = 0; const f = () => { setBow(true); clearTimeout(t); t = window.setTimeout(() => setBow(false), 1800) }; addEventListener('portfolio:bow', f); return () => { removeEventListener('portfolio:bow', f); clearTimeout(t) } }, [])
  const [noteUp, setNoteUp] = useState(false)
  const noteTimer = useRef(0)
  const xBtn = useRef<HTMLButtonElement>(null)
  const xDodges = useRef(0)
  const rickOpenedAt = useRef(0) // the X runs away from the pointer for the first 30 seconds, then holds still (Esc does nothing)
  useEffect(() => { if (rick) rickOpenedAt.current = escapeNow() }, [rick])
  const [xPos, setXPos] = useState<{ x: number; y: number } | null>(null)
  const [cenaPos, setCenaPos] = useState<{ x: number; y: number } | null>(null)
  // a taunt pops up beside the X each time it runs away (rick roll and the John Cena video)
  const [taunt, setTaunt] = useState<{ id: number; text: string; x: number; y: number } | null>(null)
  const tauntN = useRef(0)
  const tauntTimer = useRef(0)
  const sayTaunt = useCallback((x: number, y: number) => {
    if (hasPlayingVideo()) return
    const n = ++tauntN.current
    const t = TAUNTS[(n * 5 + Math.floor(Math.random() * 3)) % TAUNTS.length]
    setTaunt({ id: n, text: t[langRef.current], x, y }) // silent: the video has its own audio
    clearTimeout(tauntTimer.current)
    tauntTimer.current = window.setTimeout(() => setTaunt(null), 1500)
  }, [])
  const cenaX = useRef<HTMLButtonElement>(null)
  const cenaShownAt = useRef(0) // the X on the video runs away for its first 30 seconds, then holds still (Esc always closes)
  useEffect(() => { if (cena === 3) cenaShownAt.current = escapeNow() }, [cena])
  const [stops, setStops] = useState<{ id: string; at: number }[]>([])
  const toastTimer = useRef<number>(0)
  const collapse = useRef<ReturnType<typeof gravityCollapse> | null>(null)

  const run = useCallback((id: string, tier: Tier, prompted: boolean, cooldownMs?: number) => {
    return sched.current?.start({ id, tier, prompted, cooldownMs }) ?? false
  }, [])

  const quietRef = useRef(false) // no comments, stamps or banners while the page is falling or being put back
  const lastSay = useRef<{ text: string; at: number; replayed: boolean } | null>(null)
  // The pet robot speaks every comment, one at a time, in a speech bubble. Each stays up for at least 0.5 s plus 0.3 s per word
  // (the caller's time if longer); the next one waits its turn. A tap dismisses the current one, which skips to the next.
  const speechQ = useRef<{ text: string; ms: number }[]>([])
  const speaking = useRef(false)
  const showNext = useCallback(() => {
    clearTimeout(toastTimer.current)
    const n = speechQ.current.shift()
    if (!n) { speaking.current = false; setToast(null); return }
    speaking.current = true
    setToast(n.text)
    sfx('ding'); talk(n.text)
    const words = n.text.split(/\s+/).filter(Boolean).length
    toastTimer.current = window.setTimeout(() => showNextRef.current(), Math.max(n.ms, 500 + 300 * words))
  }, [])
  const showNextRef = useRef(showNext)
  useEffect(() => { showNextRef.current = showNext })
  const sayText = useCallback((text: string, ms = 8000) => {
    if (quietRef.current || hasPlayingVideo()) return false
    lastSay.current = { text, at: performance.now(), replayed: false }
    if (speaking.current) { speechQ.current = [...speechQ.current.filter((q) => q.text !== text), { text, ms }].slice(-2); return true }
    speechQ.current = [{ text, ms }]
    showNext()
    return true
  }, [showNext])
  useEffect(() => {
    const update = () => {
      if (!hasPlayingVideo()) return
      speechQ.current = []
      speaking.current = false
      lastSay.current = null
      clearTimeout(toastTimer.current)
      setToast(null)
      setBubble(null)
      setTaunt(null)
      stopTalking()
    }
    const events = ['play', 'pause', 'ended', 'emptied']
    events.forEach((name) => document.addEventListener(name, update, true))
    update()
    return () => events.forEach((name) => document.removeEventListener(name, update, true))
  }, [])
  useEffect(() => {
    if (!(import.meta.env.DEV || import.meta.env.MODE === 'e2e') || !new URLSearchParams(location.search).has('e2e')) return
    const w = window as unknown as { __comment?: (text: string) => boolean }
    w.__comment = sayText
    return () => { delete w.__comment }
  }, [sayText])
  const say = useCallback((slot: string, ms = 8000) => {
    const text = caption(slot, langRef.current)
    return text ? sayText(text, ms) : false
  }, [sayText])

  // caffeinated: the pet robot buzzes around the whole screen and bounces off the edges, and its speech bubble travels with it (kept inside the screen)
  useEffect(() => {
    const d = dock.current
    if (caf !== 'wired' || !d || reduced()) return
    let x = 0, y = 0, raf = 0, last = 0
    const sp = 230 + Math.random() * 110, a = (Math.PI / 6 + Math.random() * (Math.PI / 6)) + Math.floor(Math.random() * 4) * (Math.PI / 2) // always diagonal, so it covers the whole screen
    let vx = Math.cos(a) * sp, vy = Math.sin(a) * sp
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now
      const w = d.offsetWidth, h = d.offsetHeight, r = d.getBoundingClientRect()
      const homeL = r.left - x, homeT = r.top - y
      const minX = 8 - homeL, maxX = innerWidth - 8 - w - homeL, minY = 8 - homeT, maxY = innerHeight - 8 - h - homeT
      x += vx * dt; y += vy * dt
      if (x < minX) { x = minX; vx = Math.abs(vx) } else if (x > maxX) { x = maxX; vx = -Math.abs(vx) }
      if (y < minY) { y = minY; vy = Math.abs(vy) } else if (y > maxY) { y = maxY; vy = -Math.abs(vy) }
      if (Math.random() < dt * 1.5) { vx += (Math.random() - 0.5) * 180; vy += (Math.random() - 0.5) * 180; const m = Math.hypot(vx, vy) || 1, k = clamp(m, 200, 380) / m; vx *= k; vy *= k }
      d.style.translate = `${x}px ${y}px` // its speech bubble follows by itself (bubbleFollow.ts)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      // home again: the robot glides back to its corner
      d.style.transition = 'translate .9s ease-out'; d.style.translate = '0 0'
      window.setTimeout(() => { d.style.transition = ''; d.style.translate = '' }, 1000)
    }
  }, [caf])

  // wherever the robot goes (coffee, the cookie pile), what it says goes with it
  useEffect(() => (dock.current ? followRobot(dock.current) : undefined), [])

  // caffeinated: the pet robot talks every 5 to 8 s, in its own voice; when it wears off it says so and crashes with a sigh
  useEffect(() => {
    if (caf === 'off') return
    let t = 0, last = -1
    const pick = (pool: { en: string; ja: string }[]) => { let i = Math.floor(Math.random() * pool.length); if (i === last) i = (i + 1) % pool.length; last = i; return pool[i][langRef.current] }
    if (caf === 'crashed') { t = window.setTimeout(() => { sayText(pick(cafLines.crash), 6000) }, 400); return () => clearTimeout(t) }
    const loop = (ms: number) => { t = window.setTimeout(() => { if (!document.hidden) sayText(pick(cafLines.wired), 3800); loop(4500 + Math.random() * 3000) }, ms) }
    loop(1200)
    return () => clearTimeout(t)
  }, [caf, sayText])

  // scheduler + transformation intro + console banner
  useEffect(() => {
    sched.current = shared
    shared.markStart()
    sfx('alarm')
    const t = setTimeout(() => setIntro(false), reduced() ? 300 : 1600)
    if (on('consoleBanner')) {
      const c = caption('g13', langRef.current)
      console.log('%cIdris Sadiq', 'font:800 20px sans-serif;color:#ff7a45')
      if (c) console.log(c)
    }
    return () => { clearTimeout(t) }
  }, [])

  // Esc restores order; announce mode change
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // no Escape during the Rick roll, the Cena video or a clip: the X (once it stops running) is the way out
      if (e.key === 'Escape' && document.querySelector('.rick, .cena, .clip')) { e.preventDefault(); return }
      if (e.key === 'Escape') { sched.current?.noteRestore(); const falling = !!collapse.current; collapse.current?.stop(); collapse.current = null; if (falling) setMode('calm'); else tidyThen(() => setMode('calm')) }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [setMode])

  // tidy the pile if Chaos unmounts (Esc or the header toggle) while it is active. One already being put back (slowly, over twenty
  // seconds) is finished there and then: otherwise the calm page would go on drifting
  useEffect(() => () => { collapse.current?.stop(); collapse.current = null; goingBack.current?.(); goingBack.current = null }, [])

  // reading detection: slow scrolling or recent small scrolls pause unprompted gags
  useEffect(() => {
    let lastY = scrollY, lastT = performance.now(), timer = 0, lastScrollY = scrollY, lastSwish = 0
    const onScroll = () => {
      const now = performance.now(), dy = Math.abs(scrollY - lastY), dt = now - lastT
      lastY = scrollY; lastT = now
      sched.current?.setReading(dy / Math.max(1, dt) < 0.6)
      clearTimeout(timer)
      timer = window.setTimeout(() => sched.current?.setReading(false), 2000)
      const h = document.documentElement.scrollHeight - innerHeight
      const pr = h > 0 ? Math.round((scrollY / h) * 50) / 50 : 0
      setProgress((p0) => (p0 === pr ? p0 : pr))
      if (dy / Math.max(1, dt) > 2.5 && now - lastSwish > 1500) { lastSwish = now; sfx('swish') }
      // a comment is not waved away by scrolling; if one was missed, scrolling back up plays it once more
      const ls = lastSay.current
      if (!hasPlayingVideo() && ls && !ls.replayed && scrollY < lastScrollY - 200 && performance.now() - ls.at > 1500 && performance.now() - ls.at < 90000) {
        ls.replayed = true
        setToast('\u21BA ' + ls.text)
        clearTimeout(toastTimer.current)
        toastTimer.current = window.setTimeout(() => setToast(null), 8000)
      }
      lastScrollY = scrollY
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => { removeEventListener('scroll', onScroll); clearTimeout(timer) }
  }, [run, say])

  // ambient fly-by (A) and fake toasts (A)
  useEffect(() => {
    if (!on('flyby')) return
    const id = setInterval(() => {
      if (document.hidden) return
      const s = sched.current
      if (!s) return
      if (on('flyby') && Math.random() < s.ambientDensity() && run('flyby', 'A', false, 40000)) {
        // every flyer gets its own path: random side, height, wobble, spin and speed
        const R = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
        const dir = Math.random() < 0.5 ? 1 : -1
        const y0 = R(6, 66), y1 = R(6, 66)
        const wob = (f: number) => Math.max(4, Math.min(76, y0 + (y1 - y0) * f + R(-22, 22)))
        setFlyPath({
          ['--x0' as string]: dir > 0 ? '-14vw' : '114vw', ['--x1' as string]: dir > 0 ? '114vw' : '-14vw',
          ['--y0' as string]: `${y0}vh`, ['--ya' as string]: `${wob(0.33)}vh`, ['--yb' as string]: `${wob(0.66)}vh`, ['--y1' as string]: `${y1}vh`,
          ['--r0' as string]: `${R(-30, 30)}deg`, ['--r1' as string]: `${R(-40, 40)}deg`, ['--r2' as string]: `${R(-40, 40)}deg`, ['--r3' as string]: `${R(-30, 30)}deg`,
          ['--dur' as string]: `${R(7, 9).toFixed(1)}s`,
        })
        setFly(FLYERS[Math.floor(Math.random() * FLYERS.length)])
        sfx('whoosh')
        setTimeout(() => { setFly(null); s.end('flyby') }, 9500)
      }
    }, 9000)
    return () => clearInterval(id)
  }, [run])

  // click stamps (B) and Scout-free click dismiss of toasts
  useEffect(() => {
    if (!on('clickStamps')) return
    let n = 0, last = 0
    const c = (e: MouseEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('button, a, input, select, textarea, label, [role="tab"]') || quietRef.current || hasPlayingVideo()) return
      const now = performance.now()
      if (now - last < 450) return
      last = now
      const first = caption('g3', langRef.current)
      if (!first) return
      const words = langRef.current === 'en' ? [first, 'ZAP', 'PING'] : [first, 'ビリッ', 'ピコーン']
      const text = words[n % words.length]
      const sid = ++n
      setStamps((s) => [...s.slice(-3), { id: sid, x: e.clientX, y: e.clientY, text }])
      sfx('pop')
      setTimeout(() => setStamps((s) => s.filter((x) => x.id !== sid)), 700)
      setToast((t0) => { if (t0) sched.current?.noteDismiss(); return null })
    }
    addEventListener('click', c)
    return () => removeEventListener('click', c)
  }, [])

  // barrel roll: Konami code or typing "roll", every single time (not scheduled, so nothing can refuse it)
  useEffect(() => {
    if (!on('barrelRoll')) return
    let kBuf: string[] = [], tBuf = '', spinning = false, rolls = 0
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return
      kBuf = [...kBuf, e.key].slice(-10)
      tBuf = wordCounts(e) ? (tBuf + e.key.toLowerCase()).slice(-4) : '' // with the console on, the word needs it; the Konami code never does
      if (kBuf.join() === KONAMI.join() || tBuf === 'roll') {
        kBuf = []; tBuf = ''
        if (spinning) return
        award('roll')
        if (rolls++ === 0) say('g4', 4500)
        if (reduced()) return
        spinning = true
        setRoll(true)
        spinPage(() => { spinning = false; setRoll(false) })
      }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [say, award])

  // selection commentary (B)
  useEffect(() => {
    if (!on('selection')) return
    const up = () => {
      const s = getSelection()?.toString() ?? ''
      if (s.length > 12 && run('sel', 'B', true, 15000)) { say('g12', 4500); sched.current?.end('sel') }
    }
    addEventListener('mouseup', up)
    return () => removeEventListener('mouseup', up)
  }, [run, say])

  // idle nap (A) + tab title
  useEffect(() => {
    if (!on('idleNap')) return
    let t = 0
    let original = document.title
    const wake = () => { setNap(false); clearTimeout(t); t = window.setTimeout(() => setNap(true), 10000) }
    wake()
    for (const e of ['mousemove', 'keydown', 'scroll', 'touchstart']) addEventListener(e, wake, { passive: true })
    const vis = () => {
      if (document.hidden) { original = document.title; const c = caption('g8', langRef.current); if (c && c.length > 12) document.title = c }
      else document.title = original
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      clearTimeout(t); document.title = original
      for (const e of ['mousemove', 'keydown', 'scroll', 'touchstart']) removeEventListener(e, wake)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [])

  // Random events can come back if the visitor stays: the cookie, the Rick roll and the John Cena jumpscare. Only ACTIVE time counts
  // (tab visible, window focused, input in the last 20 s). A repeat comes 6 to 10 minutes after the last event, never while a project window,
  // a video or another event is open, at most 4 events a visit, and each repeat has different lines. The first Rick roll and Cena are likely; the repeats are rarer (weighted 1 to 6 against the cookie).
  const events = useRef({ count: 0, lastAt: 0, interval: newInterval(), last: '' })
  const clockRef = useRef<ActiveClock | null>(null)
  const noteEvent = useCallback(() => { events.current.count++; events.current.lastAt = clockRef.current?.activeMs() ?? 0; events.current.interval = newInterval() * (remixRef.current ? 0.45 : 1) }, [])
  const startRick = useCallback((variant: number) => {
    const root = document.documentElement
    if (variant > 0) sayText(RICK_AGAIN[(variant - 1) % RICK_AGAIN.length][langRef.current], 3500)
    if (!reduced()) root.classList.add('shake')
    award('rick'); sfx('shake')
    setRickPending(true)
    gagLater('rick', reduced() ? 0 : 1700, () => { root.classList.remove('shake'); setRickPending(false); setRick(true) })
  }, [award, sayText, gagLater])
  const startCena = useCallback((variant: number) => {
    if (variant > 0) sayText(CENA_AGAIN[(variant - 1) % CENA_AGAIN.length][langRef.current], 3000)
    award('cena')
    hitStop(60)
    setCena(1)
    gagLater('cena', 1050, () => setCena(2))
    gagLater('cena', 2600, () => setCena(3))
    if (!reduced()) { document.documentElement.classList.add('shake'); gagLater('cena', 2300, () => document.documentElement.classList.remove('shake')) }
    gagLater('cena', 2700, () => { setCena((c) => (c === 3 ? c : 0)); if (!document.querySelector('.cena-video')) sched.current?.end('cena') })
  }, [award, sayText, gagLater])
  useEffect(() => {
    const { clock, stop } = watchPage()
    clockRef.current = clock
    const busy = () => quietRef.current || document.hidden || !!document.querySelector('.page, .rick, .cena, .omae, .coffee-flood, .coffee-brew, .clip, .cookie, .summon, .pile-note, .wait-note, .blank-site, .remix-flush, .cookie-pile, .scout-dock.stuffed, .sudo-reveal, .wipe, .wish') || !!useStore.getState().wish
    const fire = (force?: string) => {
      const ev = events.current
      const rx = remixRef.current
      if (busy() || ev.count >= MAX_EVENTS + (rx ? 3 : 0)) return
      // remix: the whole pool, not just the three
      const kinds = (rx ? ['cookie', 'rick', 'cena', 'cat', 'coffee', 'omae', 'idris'] : ['cookie', 'rick', 'cena']).filter((k) => k !== ev.last)
      // the cookie is the gentle one; the Rick roll and the Cena jumpscare come up much less often
      const weights: Record<string, number> = { cookie: rx ? 4 : 6, rick: 1, cena: 1, cat: 2, coffee: 2, omae: 2, idris: 2 }
      let roll = Math.random() * kinds.reduce((n, k) => n + weights[k], 0)
      const picked = kinds.find((k) => (roll -= weights[k]) < 0) ?? kinds[0]
      const kind = force && kinds.includes(force) ? force : picked
      const variant = ev.count
      ev.last = kind
      noteEvent()
      if (kind === 'cookie') { cookieVariant.current = variant; startCookie() }
      else if (kind === 'rick') startRick(variant)
      else if (kind === 'cena') startCena(variant)
      else typeWord(kind)
    }
    const id = window.setInterval(() => { if (repeatDue({ count: remixRef.current ? Math.max(0, events.current.count - 3) : events.current.count, lastAt: events.current.lastAt, interval: events.current.interval }, clock.activeMs(), busy())) fire() }, 5000)
    // test builds only: lets a test run a repeat without waiting minutes (some of these award achievements, so the published site has no such door)
    let unhook = () => {}
    if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
      const forced = (e: Event) => fire((e as CustomEvent<string>).detail)
      addEventListener('portfolio:repeat-event', forced)
      unhook = () => removeEventListener('portfolio:repeat-event', forced)
    }
    return () => { clearInterval(id); stop(); unhook() }
  }, [noteEvent, startRick, startCena])

  // cookie banner (once per session, after a pause)
  useEffect(() => {
    if (!on('cookieBanner')) return
    try { if (sessionStorage.getItem('cookie')) return } catch { /* ignore */ }
    let id = 0
    const arrive = () => {
      if (document.querySelector('.sudo-reveal, .wish')) { id = window.setTimeout(arrive, 4000); return }
      if (feastRef.current || stuffedRef.current) return
      cookieVariant.current = 0; startCookie(); noteEvent()
    }
    id = window.setTimeout(arrive, 20000 + Math.random() * 70000) // on its own, no first press needed
    return () => clearTimeout(id)
  }, [noteEvent])
  const closeCookie = () => { setCookie(false); try { sessionStorage.setItem('cookie', '1') } catch { /* ignore */ } }
  // `light` (sudo): fewer cookies in three sizes only. Colour emoji are drawn afresh for every size, and 130 different ones stall
  // the frame in which the banner and the pile arrive on top of them.
  const cookieStorm = (light = false) => {
    sfx('chomp')
    if (reduced()) return
    const n = light ? 48 : innerWidth < 700 ? 70 : 130
    setStorm(Array.from({ length: n }, (_, i) => ({ id: i, x: Math.random() * 96, y: 6 + Math.random() * 88, s: light ? [34, 46, 58][i % 3] : 30 + Math.random() * 46, r: (Math.random() - 0.5) * 720, d: 0.9 + Math.random() * 0.9, dl: Math.random() * (light ? 0.8 : 1.5) })))
    for (const [k, ms] of [[1, 250], [2, 600], [3, 1000], [4, 1500]] as const) gagLater('cookie', ms, () => sfx(k % 2 ? 'chomp' : 'pop'))
    gagLater('cookie', 4400, () => setStorm(null))
  }
  useEffect(() => {
    if (!feast || reduced()) return
    const id = window.setInterval(() => {
      setBites((b) => {
        if (b >= 10) return b
        sfx('chomp')
        return b + 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [feast])
  // each bite: a piece of the cookie flies from the banner into the pet robot's mouth
  useEffect(() => {
    if (!feast || bites < 1 || bites > 10 || reduced()) return
    const pile = document.querySelector('.cookie-pile')?.getBoundingClientRect()
    const from = pile ?? document.querySelector('.cookie-pic')?.getBoundingClientRect()
    const to = dock.current?.getBoundingClientRect()
    if (!from || !to) return
    const el = document.createElement('span')
    el.className = 'gulp'; el.textContent = '🍪'; el.setAttribute('aria-hidden', 'true')
    document.body.appendChild(el)
    const a = el.animate([
      { transform: `translate(${from.left + from.width / 2 - 13}px, ${from.top + (pile ? from.height * 0.3 : 0)}px) scale(1) rotate(0deg)`, opacity: 1 },
      { transform: `translate(${to.left + to.width / 2 - 8}px, ${to.top + to.height * 0.55}px) scale(.35) rotate(300deg)`, opacity: 0.9 },
    ], { duration: 520, easing: 'cubic-bezier(.4, 0, .6, 1)' })
    a.onfinish = () => el.remove()
    return () => { a.cancel(); el.remove() }
  }, [feast, bites])
  // the pet robot deals with the cookie: it sneaks over and eats the crumbs (or tries to press "accept"), chokes, coughs crumbs up and apologises
  const [stuffed, setStuffed] = useState(false)
  const stuffedRef = useRef(false)
  const refusals = useRef(0)
  useEffect(() => { stuffedRef.current = stuffed }, [stuffed])
  const cookieVariant = useRef(0)
  useEffect(() => {
    if (!feast || bites < 10) return
    setFeast(false)
    setStuffed(true)
    sfx('burp')
    award('cookie')
    const v = cookieVariant.current
    sayText(v % 2 === 0 ? (langRef.current === 'en' ? 'I am so full. Do not ask me to move.' : 'おなかいっぱい。動かせないでください。') : (langRef.current === 'en' ? 'I pressed accept. Then I ate the accept. I think I am a cookie now.' : '「同意する」を押して、そのまま食べました。私はもうクッキーかもしれません。'), 4500)
    window.setTimeout(() => sfx('boing'), 1500)
    // these timers are not cleared when the effect runs again: the banner leaves with the cookie, and the robot is stuffed for 10 to 20 s, then deflates
    feastTimers.current.push(window.setTimeout(closeCookie, 1500), window.setTimeout(() => { setStuffed(false); setBites(0) }, 10000 + Math.random() * 10000))
  }, [feast, bites, award, sayText])

  // finale (C): when the contact section is reached, once
  useEffect(() => {
    if (!on('finale')) return
    const el = document.getElementById('contact')
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && run('finale', 'C', true)) {
        io.disconnect(); setFinale(true); award('finale'); sfx('fanfare'); say('g15', 7000)
        setTimeout(() => { setFinale(false); sched.current?.end('finale') }, reduced() ? 1000 : 2800)
      }
    }, { rootMargin: '-30% 0px -20% 0px', threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [run, say, award])

  // scroll rail stops: where each main section sits along the page
  useEffect(() => {
    if (!on('scrollRail')) return
    const measure = () => {
      const h = document.documentElement.scrollHeight - innerHeight
      if (h <= 0) return
      setStops(['work', 'path', 'contact'].flatMap((id) => {
        const el = document.getElementById(id)
        return el ? [{ id, at: Math.min(1, Math.max(0, (el.getBoundingClientRect().top + scrollY) / h)) }] : []
      }))
    }
    const t = setTimeout(measure, 800)
    addEventListener('resize', measure)
    return () => { clearTimeout(t); removeEventListener('resize', measure) }
  }, [])

  // random shake + rick roll while scrolling: once per page load (the scheduler remembers), after a random amount of scrolling. A 'rolled' flag in sessionStorage only exists so tests can switch it off.
  useEffect(() => {
    if (!on('rickRoll')) return
    try { if (sessionStorage.getItem('rolled')) return } catch { /* ignore */ }
    const goal = 2000 + Math.random() * 3000 // nearly everyone gets it the first time, after a random amount of scrolling
    let travelled = 0, last = scrollY, done = false
    const onScroll = () => {
      if (document.documentElement.classList.contains('all-visible')) { last = scrollY; return } // the page falling is not reading
      travelled += Math.abs(scrollY - last)
      last = scrollY
      if (done || travelled < goal * pageScale() || useStore.getState().wish || document.querySelector('.sudo-reveal, .wipe')) return
      if (!run('rick', 'C', true)) return
      done = true
      noteEvent()
      startRick(0)
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => { removeEventListener('scroll', onScroll); document.documentElement.classList.remove('shake') }
  }, [run, noteEvent, startRick])

  // buttons in the page body step away from the cursor, at most twice each; never the controls that matter
  useEffect(() => {
    if (!on('dodge') || reduced() || matchMedia('(pointer: coarse)').matches) return
    const SAFE = '.chaos-layer, .site-header, .sim, .restore, .rick, .moon, .cookie, #contact, .gallery'
    const moved = new Set<HTMLElement>()
    let busy = 0
    const move = (e: PointerEvent) => {
      const b = (e.target as HTMLElement | null)?.closest?.('main .btn, main .chip') as HTMLElement | null
      if (!b || b.closest(SAFE) || busy) return
      const n = Number(b.dataset.dodged ?? 0)
      if (n >= 2 || Math.random() > 0.55) return
      const r = b.getBoundingClientRect()
      const ang = Math.random() * Math.PI * 2
      const dx = Math.cos(ang) * (r.width + 40), dy = Math.sin(ang) * 60
      b.dataset.dodged = String(n + 1)
      sfx('boing')
      b.style.transition = 'transform .25s cubic-bezier(.3,1.6,.5,1)'
      b.style.transform = `translate(${Math.max(-r.left + 8, Math.min(innerWidth - r.right - 8, dx))}px, ${dy}px) rotate(${(Math.random() - 0.5) * 14}deg)`
      moved.add(b); busy = window.setTimeout(() => { busy = 0 }, 400)
      setTimeout(() => { b.style.transform = ''; }, 2200)
      if (n === 1) sayText(langRef.current === 'en' ? 'It does not want to be clicked. Try again.' : 'クリックされたくないようです。もう一度どうぞ。', 4500)
    }
    document.addEventListener('pointerover', move)
    return () => { document.removeEventListener('pointerover', move); clearTimeout(busy); moved.forEach((b) => { b.style.transform = ''; b.style.transition = ''; delete b.dataset.dodged }) }
  }, [sayText])

  // jumpscare: once per page load, at a random point after the reader has scrolled a good way
  useEffect(() => {
    if (!on('cena')) return
    try { if (sessionStorage.getItem('cena')) return } catch { /* ignore */ }
    if (Math.random() > 0.9) return // most visitors get it the first time
    const goal = 4500 + Math.random() * 4500
    let travelled = 0, last = scrollY, done = false
    const onScroll = () => {
      if (document.documentElement.classList.contains('all-visible')) { last = scrollY; return }
      travelled += Math.abs(scrollY - last); last = scrollY
      if (done || travelled < goal * pageScale() || document.documentElement.classList.contains('shake') || useStore.getState().wish || document.querySelector('.rick, .omae, .clip, .sudo-reveal, .wipe')) return
      // never right after another event (the Rick roll): wait until a little active time has passed since it
      if (events.current.count > 0 && (clockRef.current?.activeMs() ?? 0) - events.current.lastAt < 75_000) return
      if (!run('cena', 'C', true)) return
      done = true
      noteEvent()
      startCena(0)
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => { removeEventListener('scroll', onScroll); document.documentElement.classList.remove('shake') }
  }, [run, noteEvent, startCena])

  // cookie: type "cookie" anywhere to bring the cookie banner back, every time
  useEffect(() => {
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if (!wordCounts(e) || (e.target as HTMLElement).closest('input, textarea, select')) return
      buf = (buf + e.key.toLowerCase()).slice(-6)
      if (buf !== 'cookie') return
      buf = ''
      // the extra: while the pet robot is still stuffed it will not look at another cookie
      if (stuffedRef.current) {
        const n = refusals.current++
        sayText(NO_MORE[n % NO_MORE.length][langRef.current], 3600); sfx('boing'); return
      }
      if (feastRef.current) return // it is already eating
      startCookie()
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  // omae: type it anywhere
  useEffect(() => {
    if (!on('omae')) return
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if (!wordCounts(e) || (e.target as HTMLElement).closest('input, textarea, select')) return
      buf = (buf + e.key.toLowerCase()).slice(-4)
      if (buf !== 'omae' || omaeShowing.current) return // every time it is typed, unless it is already on screen
      buf = ''
      award('omae')
      // the video (a clip Idris chose to host) plays on a loop; with clips switched off, the old text and sting stand in
      if (HOST_THIRD_PARTY_CLIPS) { setOmaeClip(true); return }
      omaeShowing.current = true
      setOmae(1); sfx('sting')
      gagLater('omae', 1700, () => { setOmae(2); sfx('nani') })
      gagLater('omae', 4200, () => { setOmae(0); omaeShowing.current = false })
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [award, gagLater])

  // Mission Control (and the command box on phones) can run a secret without a keyboard
  const fireWord = useCallback((id: string) => {
    if (id === 'moon') { document.querySelector<HTMLElement>('.moon')?.click(); return }
    typeWord(id)
  }, [])
  // remix: a real typed word is caught on its last letter (before any gag sees it) and a different gag runs instead.
  // With the console on, typed words do nothing and the console does the dealing.
  useEffect(() => {
    if (!remix || sudoOn()) return
    let buf = '', told = false
    const k = (e: KeyboardEvent) => {
      if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      if ((e.target as HTMLElement).closest?.('input, textarea, select') || document.documentElement.classList.contains('wish-open')) return
      buf = (buf + e.key.toLowerCase()).slice(-6)
      const w = endsWithWord(buf)
      if (!w) return
      buf = ''
      e.stopImmediatePropagation(); e.preventDefault()
      if (!told) { told = true; sayText(langRef.current === 'en' ? 'Remix is on.' : 'リミックス ON。', 2500) }
      fireWord(remixMap.current[w])
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [remix, fireWord, sayText])
  // the wish voucher (wish/voucher.ts): issued the moment everything this device offers has been found (the legendary line is not needed).
  // This effect must stay above the Remix one: the voucher is stored first, and Remix then waits until it has been closed.
  // fetched a little after Chaos starts, so a voucher that is earned never waits for the network
  useEffect(() => { const id = window.setTimeout(() => { void import('./wish/Wish').catch(() => {}) }, 5000); return () => clearTimeout(id) }, [])
  const wish = useStore((s) => s.wish)
  const setWish = useStore((s) => s.setWish)
  const [voucher, setVoucher] = useState(() => loadWish())
  useEffect(() => subscribeWish(() => setVoucher(loadWish())), [])
  useEffect(() => {
    // `ach` is the list this render knows about. A voucher left unclosed on an earlier visit is due again until it is closed.
    if (issueWish(ach, keyboard) || (wishPending() && !useStore.getState().wish)) setWish('due')
  }, [ach, keyboard, setWish])
  // every achievement found: remix switches on for good (the achievements panel has the switch)
  useEffect(() => {
    if (mine.length < total || flushingRef.current || wishPending()) return
    const first = unlockRemix()
    if (!first && !remixRef.current) return // switched off in the panel: no show
    if (first) setRemixState(true)
    setFlushReal(true); setFlushRun(bumpRemixRuns())
    setFlushing(true) // a statement, then the page is flushed, comes back up, and REMIX IS ON fills the screen (RemixFlush.tsx)
  }, [mine, total, wish])
  const [flushing, setFlushing] = useState(false)
  const flushingRef = useRef(false)
  useEffect(() => { flushingRef.current = flushing }, [flushing])
  const [flushRun, setFlushRun] = useState(() => Math.max(1, remixRuns()))
  const [flushReal, setFlushReal] = useState(false) // a real completion (resets the count), not the owner's remixtest
  const endFlush = useCallback(() => {
    setFlushing(false)
    if (flushReal) {
      // a new run: the count goes back to zero and the words are dealt out again
      awarded.current.clear(); setAch([]); resetProgress(); resetSudoRun()
      remixMap.current = makeRemixMap()
    }
    setFlushReal(false)
    sayText(langRef.current === 'en' ? 'Remix is on. Even I do not know what happens now: nobody has made it this far. Godspeed, sailor.' : 'リミックスがオンになりました。この先に何が起こるかは私にもわかりません。ここまで来た人は誰もいないのです。ご武運を、船乗りさん。', 8000)
  }, [sayText, flushReal])
  // for the owner only: type remixtest to watch the flush and the REMIX IS ON banner again. It is not a secret (not in the hints, the command box or the
  // achievements), it does not unlock anything and it does not touch the Remix setting.
  useEffect(() => {
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select') || e.key.length !== 1) return
      buf = (buf + e.key.toLowerCase()).slice(-9)
      if (buf === 'remixtest') { buf = ''; if (!document.querySelector('.remix-flush')) { setFlushReal(false); setFlushRun(Math.max(1, remixRuns())); setFlushing(true) } }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  // for the owner only: type votest to look at a sample wish voucher (marked as a test, never stored, no achievement or voucher used up)
  useEffect(() => {
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select') || e.key.length !== 1) return
      buf = (buf + e.key.toLowerCase()).slice(-6)
      if (buf === 'votest') { buf = ''; if (ownerTools() && !useStore.getState().wish && !wishPending()) useStore.getState().setWish('test') }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  // ---- sudo (chaos/sudo): the console asks, this layer does. The plain words above are untouched. ------------------------------------------
  const rootLater = useCallback((ms: number, f: () => void) => { rootTimers.current.push(window.setTimeout(f, ms)) }, [])
  /** A line for when the screen is clear again: not under a popup, not while the page is on the floor. */
  const sayWhenClear = useCallback((text: string, wait = 600, ms = 6500) => {
    let tries = 0
    const attempt = () => {
      if (!quietRef.current && !document.hidden && !document.querySelector(COVERED)) { sayText(text, ms); return }
      if (++tries < 400) rootLater(500, attempt)
    }
    rootLater(wait, attempt)
  }, [sayText, rootLater])
  const runRoot = useCallback((id: string) => {
    // Remix applies here too: the words have been dealt out again, with or without permission
    const gag = remixRef.current && id in remixMap.current ? remixMap.current[id as RemixWord] : id
    const tell = (wait: number) => { const c = ROOT_CAPTIONS[gag]; if (c) sayWhenClear(c[langRef.current], wait) }
    const root = (word: string) => { dispatchEvent(new CustomEvent('portfolio:root', { detail: word })); typeWord(word) }
    if (gag === 'coffee') { setCoffee((c) => ({ n: c.n + 1, root: true })); tell(2500) }
    else if (gag === 'roll') {
      award('roll')
      const encore = () => { setRickPending(false); setRickBig(true); sfx('shake'); setRick(true); tell(1500) }
      if (reduced()) encore()
      else {
        setRoll(true); setRickPending(true)
        spinStop.current = spinPage(() => gagLater('rick', 140, () => { spinStop.current = spinPage(() => { spinStop.current = null; setRoll(false); gagLater('rick', 220, encore) }) }))
      }
    } else if (gag === 'omae') {
      const go = () => { typeWord('omae'); tell(2500) }
      if (reduced()) go()
      else { setNani(true); sfx('sting'); gagLater('omae', 1150, go); gagLater('omae', 1800, () => setNani(false)) }
    } else if (gag === 'cat') { root('cat'); setCatEars(true); tell(1500) }
    else if (gag === 'idris') { root('idris'); tell(1500) }
    else if (gag === 'cookie') { award('cookie'); cookieStorm(true); gagLater('cookie', reduced() ? 100 : 1900, () => typeWord('cookie')); tell(4500) }
    else if (gag === 'moon') { setRootMoon(true); fireWordRef.current('moon'); tell(3000) }
    else { typeWord(gag); tell(2500) } // a secret added later: its plain word, and a caption if it has one
    // cookieStorm only uses state setters and timers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [award, sayWhenClear, rootLater, gagLater])
  const fireWordRef = useRef(fireWord)
  useEffect(() => { fireWordRef.current = fireWord }, [fireWord])
  useEffect(() => {
    const spoken = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; ms: number; later?: boolean }>).detail
      if (d.later) sayWhenClear(d.text, 900, d.ms)
      else sayText(d.text, d.ms)
    }
    const ran = (e: Event) => runRoot((e as CustomEvent<{ id: string }>).detail.id)
    const wiping = () => { if (!quietRef.current && !flushingRef.current) { setToast(null); setWipe(true); award('rootkit') } }
    // the console's requests are only heard when there is a console: otherwise a line in the browser's tools could run them
    const list: [string, (e: Event) => void][] = [['portfolio:say', spoken], ...(sudoOn() ? [['portfolio:sudo-run', ran], ['portfolio:wipe', wiping]] as [string, (e: Event) => void][] : [])]
    for (const [n, f] of list) addEventListener(n, f)
    const unaward = onAward(award) // not a window event: a page-wide event would let anyone award anything from the browser's console
    return () => { unaward(); for (const [n, f] of list) removeEventListener(n, f) }
  }, [award, sayText, sayWhenClear, runRoot])
  // the pretend wipe uses the Moon's physics; the same cleanup (Restore order, Escape, leaving Chaos) covers it
  const startFall = useCallback(() => { collapse.current = gravityCollapse(1, { keepHeader: true, inView: true }) }, [])
  const endFall = useCallback(() => { const c = collapse.current; if (c) { collapse.current = null; c.stop() } }, [])
  const wipeFalls = useCallback(() => { quietRef.current = false; sayText(sudoText.wipe.panic[langRef.current], 2600); quietRef.current = true }, [sayText])
  const wipeStop = useRef<((why: AbortWhy) => void) | null>(null)
  const wipeOver = useCallback((how: 'done' | 'cancelled' | 'stopped') => {
    setWipe(false); quietRef.current = false
    if (how === 'stopped') return // a kill command or the usage limit: whoever stopped it has already said why
    const line = how === 'cancelled' ? sudoText.wipe.cancelled : reduced() ? sudoText.wipe.doneReduced : sudoText.wipe.done
    sayWhenClear(line[langRef.current], 500)
  }, [sayWhenClear])

  // ---- what can be stopped, and how (gags.ts) ----------------------------------------------------------------------------------------------
  useGag('rick', rick || rickPending, () => {
    dropTimers('rick'); spinStop.current?.(); spinStop.current = null
    document.documentElement.classList.remove('shake')
    setRickPending(false); setRoll(false); setRick(false); setRickBig(false); setXPos(null); setTaunt(null); xDodges.current = 0
    sched.current?.end('rick')
  })
  useGag('cena', cena > 0, () => {
    dropTimers('cena'); document.documentElement.classList.remove('shake')
    setCena(0); setCenaPos(null); setTaunt(null)
    sched.current?.end('cena')
  })
  useGag('omae', omaeClip || omae > 0 || nani, () => {
    dropTimers('omae'); omaeShowing.current = false
    setOmaeClip(false); setOmae(0); setNani(false)
  })
  useGag('cookie', cookie || feast || storm !== null, () => {
    dropTimers('cookie'); feastTimers.current.forEach(clearTimeout); feastTimers.current = []
    document.querySelectorAll('.gulp').forEach((e) => e.remove())
    closeCookie(); setFeast(false); setBites(0); setStorm(null); setStuffed(false)
  })
  useGag('moon', pile || restoring, () => {
    clearTimeout(noteTimer.current); restoreTimer.current()
    collapse.current?.stop(); collapse.current = null // the quick way back
    stopWork.current?.(); stopWork.current = null
    quietRef.current = false
    setPile(false); setRestoring(false); setNoteUp(false); setRootMoon(false)
    sched.current?.end(moonId.current)
  })
  useGag('wipe', wipe, (why) => wipeStop.current?.(why))
  useGag('remix', flushing, () => {})

  // coffee: type it anywhere
  useEffect(() => {
    if (!on('coffee')) return
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if (!wordCounts(e) || (e.target as HTMLElement).closest('input, textarea, select')) return
      buf = (buf + e.key.toLowerCase()).slice(-6)
      if (buf === 'coffee') { buf = ''; setCoffee((c) => ({ n: c.n + 1 })) }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  // click a line of text: it breaks into words that fall, then re-forms
  useEffect(() => {
    if (!on('shatter') || reduced()) return
    let last = 0
    const c = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('main p, main li, main h3')
      if (!el || el.closest('.sim, .rick, a, button') || el.children.length > 0 || el.dataset.broken) return
      const text = el.textContent ?? ''
      if (text.length < 12 || text.length > 420 || performance.now() - last < 3500 || Math.random() > 0.45) return
      last = performance.now()
      el.dataset.broken = '1'
      sfx('crack')
      // the page's own text is set aside and put back as it was, never rebuilt from a copy: React goes on writing into those very nodes
      const kept = [...el.childNodes]
      const words = text.split(/(\s+)/)
      el.textContent = ''
      for (const w of words) {
        if (/^\s+$/.test(w) || !w) { el.append(w); continue }
        const sp = document.createElement('span')
        sp.textContent = w
        sp.className = 'shard'
        sp.style.setProperty('--tx', `${(Math.random() - 0.5) * 160}px`)
        sp.style.setProperty('--ty', `${60 + Math.random() * 140}px`)
        sp.style.setProperty('--rot', `${(Math.random() - 0.5) * 120}deg`)
        sp.style.animationDelay = `${Math.random() * 0.35}s`
        el.append(sp)
      }
      const shard = el.querySelector('.shard')
      // if the page has written new text meanwhile (the language was switched), the pieces are gone already and the new text stays
      setTimeout(() => { if (shard && shard.parentNode === el) el.replaceChildren(...kept); delete el.dataset.broken }, 3200)
    }
    document.addEventListener('click', c)
    return () => document.removeEventListener('click', c)
  }, [])

  // section notes: a comment arrives only once the reader has settled in that section (its middle band of the screen for 1.5 s)
  useEffect(() => {
    if (!on('sectionNotes')) return
    let lastNote = -Infinity, lastScrollAt = 0
    const onScroll = () => { lastScrollAt = performance.now() }
    addEventListener('scroll', onScroll, { passive: true })
    const timers = new Map<string, number>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = e.target.id
        if (!e.isIntersecting) { clearTimeout(timers.get(id)); timers.delete(id); continue }
        // the comment waits until the reader has really arrived: the section is in the upper part of the screen and the scrolling has stopped
        const arrive = () => {
          const n = SECTION_NOTES[id]
          if (performance.now() - lastScrollAt < 1200) { timers.set(id, window.setTimeout(arrive, 600)); return }
          if (!n || performance.now() - lastNote < 12000 || !run('sec-' + id, 'B', true, 600000)) return
          lastNote = performance.now()
          const text = (n.slot && caption(n.slot, langRef.current)) || (n.alt && Math.random() < 0.5 ? n.alt : n)[langRef.current]
          sayText(text, 9500)
          setTimeout(() => sched.current?.end('sec-' + id), 9600)
        }
        timers.set(id, window.setTimeout(arrive, 2500))
      }
    }, { rootMargin: '-15% 0px -75% 0px', threshold: 0 })
    for (const id of Object.keys(SECTION_NOTES)) { const el = document.getElementById(id); if (el) io.observe(el) }
    return () => { io.disconnect(); removeEventListener('scroll', onScroll); timers.forEach((t) => clearTimeout(t)) }
  }, [run, sayText])

  // a very soft tick when the pointer moves onto a button or link
  useEffect(() => {
    let last = 0
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const el = (e.target as HTMLElement).closest?.('button, .btn, .chip, a, summary, .thumb')
      if (!el || el.closest('.sfx-btn, .flyby, .scout-dock')) return
      const now = performance.now()
      if (now - last < 120) return
      last = now
      sfx('tick')
    }
    document.addEventListener('pointerover', over)
    return () => document.removeEventListener('pointerover', over)
  }, [])

  // a small blip for every button, chip, tab and link in the page (the dedicated gags have their own sounds)
  useEffect(() => {
    const c = (e: MouseEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('.sfx-btn, .flyby, .scout-dock, .moon')) return
      if (el.closest('button, .btn, .chip, a, summary, [role="tab"], .thumb')) sfx('blip')
    }
    document.addEventListener('click', c, true)
    return () => document.removeEventListener('click', c, true)
  }, [])

  // a soft tick each time the rocket on the scroll rail passes a section stop
  useEffect(() => {
    if (!on('scrollRail')) return
    const prev = prevP.current
    prevP.current = progress
    for (const st of stops) if ((prev < st.at && progress >= st.at) || (prev > st.at && progress <= st.at)) { sfx('pop'); break }
  }, [progress, stops])

  // simulation gags (P-series)
  useEffect(() => {
    if (!on('simGags')) return
    return subscribe((name) => {
      if (!SIM_EVENTS.has(name)) return
      award('sim'); sfx('blip')
      if (run('sim-' + name, 'B', true, 12000)) { say(name, 6500); setTimeout(() => sched.current?.end('sim-' + name), 6600) }
    })
  }, [run, say, award])

  // Moon (G1): gravity collapse
  const press = useCallback(() => {
    if (pile || restoring || wipe || moonCount >= 3) return // never a second collapse on top of the pretend wipe's
    const stage = moonCount
    const id = 'moon' + stage
    if (!run(id, 'C', true)) return
    hitStop(60)
    setMoonCount(stage + 1)
    if (stage === 2) { // third press: no physics, just the song
      award('moon3'); sched.current?.end(id)
      sfx('warp'); setRick(true)
      return
    }
    if (reduced()) { say('g1', 4000); sched.current?.end(id); return }
    moonId.current = id
    quietRef.current = true; setToast(null); setStorm(null)
    fall(stage === 0 ? 1 : -1)
    setPile(true)
    setPileStage(stage)
    pileStageRef.current = stage
    setNoteUp(false)
    clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => setNoteUp(true), 4300) // once it has all landed, the page speaks
    award(stage === 0 ? 'moon' : 'moonup')
    collapse.current = gravityCollapse(stage === 0 ? 1 : -1)
  }, [pile, restoring, wipe, moonCount, run, say, award])

  const restore = useCallback(() => {
    clearTimeout(noteTimer.current)
    setNoteUp(false)
    const back = collapse.current
    const ms = back?.stop(true) ?? 0 // slowly
    goingBack.current = back ? back.finish : null
    collapse.current = null
    sfx('restore')
    setPile(false)
    setRootMoon(false)
    setCount(10)
    setRestoring(true)
    stopWork.current?.(); stopWork.current = startConstruction() // construction noise while the page is "fixed"
    restoreTimer.current()
    restoreTimer.current = escapeTimeout(() => { setRestoring(false); quietRef.current = false; stopWork.current?.(); stopWork.current = null }, pileStageRef.current === 1 ? Math.max(ms + 300, 22000) : ms + 300) // second press: 10 to 2, a 3 s slip, then 10 to 0
    sched.current?.end(moonId.current)
  }, [])

  // the name (G2): it breaks into letters that tumble in a physics world on entering Chaos, on hover and on a tap, then settles back
  useEffect(() => {
    if (!on('moon')) return
    const h = document.querySelector<HTMLElement>('h1[data-name]')
    if (!h) return
    let lastAuto = -Infinity
    const auto = () => { if (performance.now() - lastAuto > 20000 && breakName(h)) lastAuto = performance.now() }
    const click = () => {
      if (isBroken(h)) { reassembleName(h); return }
      if (!breakName(h)) return
      lastAuto = performance.now()
      sfx('crack')
      award('letters')
      if (!namedOnce.current) { namedOnce.current = true; say('g2', 6000) }
    }
    const hover = (e: PointerEvent) => { if (e.pointerType === 'mouse') auto() }
    const enter = window.setTimeout(auto, reduced() ? 600 : 2200)
    h.addEventListener('click', click)
    h.addEventListener('pointerenter', hover)
    return () => { clearTimeout(enter); h.removeEventListener('click', click); h.removeEventListener('pointerenter', hover); reassembleName(h) }
  }, [say, award])
  const namedOnce = useRef(false)

  // Scout clicks: every click gets a short remark and the robot gets angrier; too many and the site explodes and evicts you
  const clicks = useRef(0)
  // The pet robot's face and moves (Scout.tsx, chaos.css ".scout-dock.pose-..."). What it shows depends on what is going on, in this order:
  // a short reaction ("flash"), the big set pieces, being poked, napping, and then little bits of life of its own when nothing else is happening.
  const [flash, setFlash] = useState<Pose | null>(null)
  const flashT = useRef(0)
  const react = useCallback((p: Pose, ms = 1500) => { setFlash(p); clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(null), ms) }, [])
  useEffect(() => {
    const f = (e: Event) => react((e as CustomEvent<Pose>).detail)
    addEventListener('portfolio:scout', f)
    return () => { removeEventListener('portfolio:scout', f); clearTimeout(flashT.current) }
  }, [react])
  useEffect(() => { if (caf === 'wired') react('sip', 1700) }, [caf, react]) // a sip of coffee first, then the shakes
  // bugs (A): a few tiny bugs wander in (Bugs.tsx), once per session (remembered in sessionStorage), never over a popup or during another gag
  const [bugs, setBugs] = useState(false)
  useEffect(() => {
    if (!on('bugs')) return
    let t = 0
    const seen = () => { try { return sessionStorage.getItem('bugs') === '1' } catch { return false } }
    const calm = () => !document.hidden && !quietRef.current && !feastRef.current && !stuffedRef.current && !flushingRef.current
      && !document.querySelector('.page, .rick, .cena, .omae, .coffee-flood, .coffee-brew, .clip, .cookie, .summon, .pile-note, .wait-note, .blank-site, .remix-flush, .cookie-pile, .bugs, .sudo-win, .sudo-reveal, .wipe, .wish') && !useStore.getState().wish
    const attempt = () => {
      if (seen()) return
      const started = calm() && run('bugs', 'A', false, 60000)
      if (started) { try { sessionStorage.setItem('bugs', '1') } catch { /* ignore */ } setBugs(true); return }
      t = window.setTimeout(attempt, 20000)
    }
    t = window.setTimeout(attempt, 35000 + Math.random() * 30000)
    const forced = () => { if (!document.querySelector('.bugs')) { run('bugs', 'A', false, 0); setBugs(true) } } // lets a test (or the owner) see it at once
    // for the owner only: type bugtest to see the bugs at once. Not a secret: not in the hints, the command box or the achievements, and it unlocks nothing.
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select') || e.key.length !== 1) return
      buf = (buf + e.key.toLowerCase()).slice(-7)
      if (buf === 'bugtest') { buf = ''; forced() }
    }
    addEventListener('portfolio:bugs', forced); addEventListener('keydown', k)
    return () => { clearTimeout(t); removeEventListener('portfolio:bugs', forced); removeEventListener('keydown', k) }
  }, [run])
  const [watching, setWatching] = useState('') // which full-screen thing is up (a clip or the portrait), so the robot can react to it
  useEffect(() => {
    const id = window.setInterval(() => {
      const m = /([\w-]+)-poster/.exec(document.querySelector('.clip video')?.getAttribute('poster') ?? '')
      setWatching(m ? m[1] : document.querySelector('.summon') ? 'summon' : '')
    }, 400)
    return () => clearInterval(id)
  }, [])
  const [idlePose, setIdlePose] = useState<Pose>('idle')
  useEffect(() => {
    let t = 0, back = 0
    const next = () => {
      t = window.setTimeout(() => {
        if (!document.hidden && !feastRef.current && !stuffedRef.current && !flushingRef.current && !document.querySelector('.rick, .cena, .clip, .summon, .remix-flush, .wish')) {
          const picks: { p: Pose; ms: number }[] = [{ p: 'yawn', ms: 2300 }, { p: 'whistle', ms: 3000 }, { p: 'look', ms: 2400 }, { p: 'wave', ms: 2200 }, { p: 'happy', ms: 1300 }, { p: 'look', ms: 2400 }]
          const pick = picks[Math.floor(Math.random() * picks.length)]
          setIdlePose(pick.p); clearTimeout(back); back = window.setTimeout(() => setIdlePose('idle'), pick.ms)
        }
        next()
      }, 6500 + Math.random() * 8000)
    }
    next()
    return () => { clearTimeout(t); clearTimeout(back) }
  }, [])
  // The popups (Cena, Omae, the cat clip, the portrait, tell-me) cover the whole screen, so the robot would act out its reaction where nobody can see it.
  // It waits, and reacts when the popup has gone. The Rick roll is the exception: its backdrop is see-through, so the dance stays.
  const scare = cena > 0 ? 'cena' : omae > 0 || omaeClip || watching === 'omae' ? 'omae' : watching === 'cat' || watching === 'summon' ? 'cat' : watching === 'tell-me' ? 'tell' : ''
  const lastScare = useRef('')
  useEffect(() => {
    const was = lastScare.current
    lastScare.current = scare
    if (!was || scare) return
    const timers: number[] = []
    const after = (ms: number, f: () => void) => { timers.push(window.setTimeout(f, ms)) }
    // a short wait first: the popups hand over to each other (Omae's text, then its clip) and that must not count as the end
    after(450, () => {
      if (was === 'cena') { react('shock', 1500); after(1500, () => react('salute', 2600)) }
      else if (was === 'omae') { react('shock', 1500); after(1500, () => react('dizzy', 1900)) }
      else if (was === 'cat') react('love', 3200)
      else react('annoyed', 2800)
    })
    return () => timers.forEach(clearTimeout)
  }, [scare, react])
  const pose: Pose =
    stuffed || feast ? 'idle'
    : caf !== 'off' ? (flash === 'sip' ? 'sip' : 'idle')
    : flushing ? 'panic'
    : rick ? 'dance'
    : flash ?? (nap ? 'sleepy' : anger > 4 ? 'annoyed' : idlePose)

  const poke = () => {
    if (!on('scoutClicks') || hasPlayingVideo()) return
    clicks.current++
    const n = clicks.current
    clearTimeout(calmDown.current)
    calmDown.current = window.setTimeout(() => { clicks.current = 0; setAnger(0); setBubble(null) }, 7000)
    if (n > MAD.length) {
      const r = dock.current?.getBoundingClientRect()
      clearTimeout(calmDown.current); clearTimeout(bubbleTimer.current)
      setBubble(null)
      sfx('boom'); award('evicted')
      if (r) { setBoom({ id: Date.now(), x: r.left + r.width / 2, y: r.top + r.height / 2 }); setTimeout(() => setBoom(null), 1800) }
      if (!reduced()) { document.documentElement.classList.add('shake'); setTimeout(() => document.documentElement.classList.remove('shake'), 1100) }
      setTimeout(() => {
        clicks.current = 0
        setEvicted(true)
        setMode('calm')
        scrollTo({ top: 0, behavior: 'instant' })
      }, reduced() ? 400 : 1500)
      return
    }
    react(n <= 2 ? 'happy' : n <= 4 ? 'dizzy' : 'annoyed', 1500)
    setBubble(MAD[n - 1][langRef.current])
    setAnger(n)
    angerBeep(n)
    clearTimeout(bubbleTimer.current)
    bubbleTimer.current = window.setTimeout(() => setBubble(null), 2400)
  }

  const pct = Math.round(progress * 100)

  return (
    <div className={roll ? 'chaos-layer barrel' : 'chaos-layer'}>
      <p className="sr-only" role="status">
        {lang === 'en' ? 'Chaos mode on. Decorative animations active. Press Escape to restore.' : 'カオスモード。装飾アニメーションが動いています。Escapeキーで元に戻せます。'}
      </p>
      {intro && !reduced() && (
        <div className="intro" aria-hidden="true">
          <div className="intro-box">{caption('warn', lang) ?? ''}</div>
          <span className="intro-rocket">🚀</span>
        </div>
      )}
      {fly && (
        <div className="flyby" aria-hidden="true" style={flyPath} onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          const emoji = fly
          setFly(null); sched.current?.end('flyby')
          sfx('whistle')
          const drop = Math.max(80, innerHeight - r.top - 70)
          setCrash({ id: Date.now(), x: r.left, y: r.top, emoji, dy: drop })
          setTimeout(() => {
            setCrash(null)
            setBoom({ id: Date.now(), x: r.left + 60, y: innerHeight - 34 })
            setTimeout(() => setBoom(null), 1800)
            sfx('boom'); award('crash')
            const g = GUILT[Math.floor(Math.random() * GUILT.length)]
            sayText(g[langRef.current], 10500)
            if (!reduced()) { document.documentElement.classList.add('shake'); setTimeout(() => document.documentElement.classList.remove('shake'), 650) }
          }, reduced() ? 300 : 1300)
        }}>{fly}</div>
      )}
      {crash && (
        <div key={crash.id} className="crash" aria-hidden="true" style={{ left: crash.x, top: crash.y, ['--dy' as string]: `${crash.dy}px` }}>
          <span className="crash-ship">{crash.emoji}</span>
          <span className="crash-smoke" style={{ animationDelay: '0s' }}>💨</span>
          <span className="crash-smoke" style={{ animationDelay: '.25s', left: -34 }}>💨</span>
          <span className="crash-smoke" style={{ animationDelay: '.5s', left: -58 }}>💨</span>
        </div>
      )}
      {boom && (
        <div key={boom.id} className="boom" aria-hidden="true" style={{ left: boom.x, top: boom.y }}>
          <span className="boom-flash" />
          <span className="boom-core">💥</span>
          {['🔥', '💥', '🔥', '✨', '💥', '🔥', '✨', '💥'].map((e, i) => (
            <span key={i} className="boom-bit" style={{ ['--a' as string]: `${i * 45}deg`, ['--d' as string]: `${90 + (i % 3) * 50}px` }}>{e}</span>
          ))}
        </div>
      )}
      {on('scrollRail') && !reduced() && (
        <nav className="rail" aria-label={lang === 'en' ? 'Page progress' : 'ページの進み具合'}>
          <span className="rail-track" aria-hidden="true" />
          {stops.map((st) => (
            <a key={st.id} className="rail-stop" href={'#' + st.id} style={{ top: `${st.at * 100}%` }}>
              <span>{st.id}</span>
            </a>
          ))}
          <span className="rail-rocket" style={{ top: `${progress * 100}%` }} aria-hidden="true">🚀<small>{pct}%</small></span>
        </nav>
      )}
      {wipe && <Wipe lang={lang} startFall={startFall} endFall={endFall} onFall={wipeFalls} onDone={wipeOver} stopRef={wipeStop} />}
      {nani && (
        <div className="nani-storm" aria-hidden="true">
          {Array.from({ length: 22 }, (_, i) => <span key={i} style={{ left: `${(i * 37) % 86 + 2}%`, top: `${(i * 53) % 78 + 6}%`, animationDelay: `${(i % 11) * 0.07}s`, rotate: `${((i * 29) % 40) - 20}deg`, fontSize: `${30 + ((i * 7) % 5) * 11}px` }}>{lang === 'en' ? 'NANI?!' : 'なに？！'}</span>)}
        </div>
      )}
      {cena > 0 && (
        <div className={cena < 3 ? 'cena' : 'cena cena-steady'} role="dialog" onPointerMove={(e) => {
          const x = cenaX.current
          if (!x || cena < 3 || escapeNow() - cenaShownAt.current > 30000) return
          const r = x.getBoundingClientRect()
          if (Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) > 160) return
          const m = 28
          let nx = 0, ny = 0
          for (let k = 0; k < 8; k++) {
            nx = m + Math.random() * (innerWidth - 2 * m - 48); ny = m + Math.random() * (innerHeight - 2 * m - 48)
            if (Math.hypot(e.clientX - nx, e.clientY - ny) > 260) break
          }
          setCenaPos({ x: nx, y: ny }); sayTaunt(nx, ny)
        }} aria-label={lang === 'en' ? 'And his name is John Cena' : 'そして彼の名は、ジョン・シーナ'}>
          <p className="cena-a" aria-hidden="true">{lang === 'en' ? 'AND HIS NAME IS' : 'そして彼の名は'}</p>
          {cena > 1 && <p className="cena-b" aria-hidden="true">JOHN CENA</p>}
          {cena > 2 && (
            <LoopVideo className="cena-video" name="cena-90" label={lang === 'en' ? 'Entrance theme' : '入場テーマ'} />
          )}
          {cena > 2 && <Countdown seconds={30} lang={lang} />}
          {cena > 2 && (
            <button ref={cenaX} className="btn cena-x" autoFocus aria-label={lang === 'en' ? 'Close' : '閉じる'}
              style={cenaPos ? { left: cenaPos.x, top: cenaPos.y, right: 'auto' } : undefined}
              onClick={() => { setCena(0); setCenaPos(null); sched.current?.end('cena') }}><X size={22} aria-hidden="true" /></button>
          )}
        </div>
      )}
      {taunt && <span key={taunt.id} className={taunt.x > 220 ? 'x-taunt left' : 'x-taunt'} style={{ left: taunt.x + (taunt.x > 220 ? -12 : 60), top: taunt.y + 6 }} aria-hidden="true">{taunt.text}</span>}
      {bugs && <Bugs lang={lang} say={sayText} onDone={() => { setBugs(false); sched.current?.end('bugs') }} />}
      {on('coffee') && <Coffee lang={lang} fire={coffee} say={sayText} award={award} start={() => run('coffee', 'C', true)} end={() => sched.current?.end('coffee')} />}
      <HintBot lang={lang} found={mine} say={sayText} fire={fireWord} award={award} remixMap={remix ? remixMap.current : null} />
      <CornerMenu lang={lang} />
      <Narrators lang={lang} found={mine} say={sayText} award={award} />
      <WorkAwards award={award} />
      <Ending lang={lang} found={ach} award={award} />
      {omaeClip && <Clip name="omae" closeAfter={20_000} lang={lang} label={lang === 'en' ? 'You are already dead' : 'お前はもう死んでいる'} onClose={() => setOmaeClip(false)} />}
      {omae > 0 && (
        <div className="omae" role="status" aria-label={lang === 'en' ? 'You are already dead. What?!' : 'お前はもう死んでいる。なに？！'}>
          <div className="omae-bar" aria-hidden="true" />
          <p className="omae-line" aria-hidden="true">{lang === 'en' ? 'You are already dead.' : 'お前はもう死んでいる'}</p>
          {omae > 1 && <p className="omae-nani" aria-hidden="true">{lang === 'en' ? 'WHAT?!' : 'なに？！'}</p>}
          <div className="omae-bar" aria-hidden="true" />
        </div>
      )}
      {rick && (
        <div className={rickBig ? 'rick rick-big' : 'rick'} role="dialog" aria-modal="true" aria-label={lang === 'en' ? 'A short interruption' : '少しだけ中断'}
          onPointerMove={(e) => {
            const x = xBtn.current
            if (!x || escapeNow() - rickOpenedAt.current > 30000) return
            const r = x.getBoundingClientRect()
            if (Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) > 160) return
            xDodges.current++
            const m = 28
            let nx = 0, ny = 0
            for (let k = 0; k < 8; k++) { // pick a spot that is not near the cursor
              nx = m + Math.random() * (innerWidth - 2 * m - 48); ny = m + Math.random() * (innerHeight - 2 * m - 48)
              if (Math.hypot(e.clientX - nx, e.clientY - ny) > 260) break
            }
            setXPos({ x: nx, y: ny }); sayTaunt(nx, ny)
          }}>
          <Countdown seconds={30} lang={lang} />
          <button ref={xBtn} className="btn rick-x" aria-label={lang === 'en' ? 'Close' : '閉じる'}
            style={xPos ? { left: xPos.x, top: xPos.y, right: 'auto' } : undefined}
            onClick={() => { setRick(false); setRickBig(false); setXPos(null); xDodges.current = 0; sched.current?.end('rick') }}>
            <X size={22} aria-hidden="true" />
          </button>
          <div className="rick-box">
            <LoopVideo className="rick-video" name="rick-90" label={lang === 'en' ? 'Never Gonna Give You Up' : '定番の一曲'} />
          </div>
          <div className="rick-crew" aria-hidden="true">{[0, 1].map((i) => <span key={i} className="rick-dancer"><Scout size={100} pose="dance" /></span>)}</div>
        </div>
      )}
      {on('moon') && !pile && !restoring && moonCount < 3 && (
        <button className="moon" onClick={press} aria-label={lang === 'en' ? 'Do not press (moon)' : '押さないで（月）'}>
          🌙 <span>{lang === 'en' ? 'Do not press' : '押さないで'}</span>
        </button>
      )}
      {/* after the third press the button stays, locked: the padlock and a tag saying why */}
      {on('moon') && !pile && !restoring && moonCount >= 3 && (
        <button className={`moon locked${rattle ? ' rattle' : ''}${reshow ? ' reshow' : ''}`} aria-disabled="true"
          aria-label={lang === 'en' ? 'Locked. Your button privileges have been revoked.' : 'ロック中。ボタンの使用権限は取り消されました。'}
          onClick={() => { sfx('error'); setRattle(true); window.setTimeout(() => setRattle(false), 450); if (!reshow) { setReshow(true); window.setTimeout(() => setReshow(false), 9000) } }}>
          <span aria-hidden="true">🌙</span>
          <Lock className="moon-lock" size={46} strokeWidth={2.6} aria-hidden="true" />
          <b className="moon-tag">{lang === 'en' ? 'Your button privileges have been revoked' : 'ボタンの使用権限は取り消されました'}</b>
        </button>
      )}
      {restoring && <div className="blank-site" aria-hidden="true" />}
      {restoring && (
        <div className="wait-note" role="status">
          <div className="wait-main">
            <p>{forgot ? (lang === 'en' ? 'Uh oh. I forgot what number I was at.' : 'あれ。今、何番まで数えたか忘れました。') : (lang === 'en' ? 'Yes, you have to wait.' : 'はい、待つ必要があります。')}</p>
            <strong aria-hidden="true">{count}</strong>
          </div>
          <p className="wait-sub">{FIX_NOTES[Math.min(pileStage, 1)][lang]}</p>
        </div>
      )}
      {pile && noteUp && (
        <div className={pileStage === 1 ? 'pile-note angry' : 'pile-note'} role="alertdialog" aria-label={lang === 'en' ? 'A message from the page' : 'ページからのメッセージ'}>
          <p>{PILE_NOTES[pileStage][lang]}{rootMoon && <b className="pile-root"> {sudoText.rootExtra.moon[lang]}</b>}</p>
          <button className="btn pile-x" autoFocus onClick={restore} aria-label={lang === 'en' ? 'Close and put everything back' : '閉じて元に戻す'}><X size={20} aria-hidden="true" /></button>
        </div>
      )}
      <MuteButton lang={lang} />
      {flushing && <RemixFlush lang={lang} total={total} run={flushRun} onDone={endFlush} />}
      <CommandBox lang={lang} run={(w) => fireWord(remixRef.current && w in remixMap.current ? remixMap.current[w as RemixWord] : w)} />
      <Conjure lang={lang} say={sayText} award={award} />
      {(mine.length > 0 || voucher) && (
        <div className="ach">
          <button className="btn" aria-expanded={achOpen} onClick={() => setAchOpen((o) => !o)}>
            <span className="ach-word">{lang === 'en' ? 'Achievements' : '実績'}</span> {mine.length}/{total}{remix && <span className="remix-tag"> REMIX</span>}
          </button>
          {achOpen && voucher && (
            <button className="btn wish-reopen" onClick={() => { setAchOpen(false); setWish('view') }}>{WISH_TEXT.reopen[lang]}</button>
          )}
          {achOpen && remixUnlocked() && (
            <button className="btn remix-btn" aria-pressed={remix} onClick={() => { const n = !remix; setRemix(n); setRemixState(n); if (n) remixMap.current = makeRemixMap() }}>
              {lang === 'en' ? `Remix: ${remix ? 'on' : 'off'}` : `リミックス：${remix ? 'オン' : 'オフ'}`}
            </button>
          )}
          {achOpen && mine.length > 0 && <ul>{mine.map((a) => <li key={a}>{a === 'idris' && <img className="ach-thumb" src={`${import.meta.env.BASE_URL}media/img/idris-whimsy-480.jpg`} alt="" width={28} height={28} />}{ACH[a][lang]}{isHelped(a) && <b className="ach-help"> · {lang === 'en' ? 'SOLVED WITH HELP' : 'ヒントで解決'}</b>}</li>)}{!voucher && <li className="wish-tease">{WISH_TEXT.tease[lang]}</li>}</ul>}
        </div>
      )}
      <div ref={dock} className={`${anger > 6 ? 'scout-dock mad' : 'scout-dock'}${caf === 'wired' ? ' wired' : caf === 'crashed' ? ' crashed' : ''}${bow ? ' bow' : ''}${feast && bites < 10 ? ' eating' : ''}${stuffed ? ' stuffed' : ''}${pose !== 'idle' ? ' pose-' + pose : ''}`} aria-hidden="true" onClick={poke} style={{ ['--anger' as string]: anger / MAD.length, ['--full' as string]: stuffed ? 5 : feast ? Math.min(bites, 10) / 2 : 0 }}>
        {bubble && <span className="bubble">{bubble}</span>}
        {nap && <span className="zzz">Zzz</span>}
        {stuffed && <span className="crumbs" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>}
        {caf === 'wired' && <span className="speedlines" aria-hidden="true"><i /><i /><i /></span>}
        {feast && bites < 10 && (
          <span className="cookie-pile" aria-hidden="true">
            {Array.from({ length: 10 - bites }, (_, i) => {
              const row = i < 4 ? 0 : i < 7 ? 1 : i < 9 ? 2 : 3, col = i < 4 ? i : i < 7 ? i - 4 : i < 9 ? i - 7 : 0
              return <i key={i} style={{ ['--c' as string]: col + row * 0.5, ['--r' as string]: row, ['--t' as string]: ((i * 37) % 21) - 10 + 'deg' }}>🍪</i>
            })}
          </span>
        )}
        <Scout size={84} mood={caf} pose={pose} full={stuffed ? 5 : feast ? Math.min(bites, 10) / 2 : 0} stuffed={stuffed} ears={catEars} />
      </div>
      {stamps.map((s) => <span key={s.id} className="stamp" style={{ left: s.x, top: s.y }} aria-hidden="true">{s.text}</span>)}
      {toast && (
        <div className="toast" role="status" onClick={() => { showNext(); sched.current?.noteDismiss() }}>
          <span>{toast}</span>
          <button className="toast-x" onClick={(e) => { e.stopPropagation(); showNext(); sched.current?.noteDismiss() }} aria-label={lang === 'en' ? 'Close comment' : 'コメントを閉じる'}><X size={16} aria-hidden="true" /></button>
        </div>
      )}
      {cookie && !pile && !restoring && (
        <div className="cookie" role="dialog" aria-label="cookies">
          <span>{caption('g14', lang) ?? ''} <span className={`cookie-pic bites-${Math.min(5, Math.floor(bites / 2))}`} aria-hidden="true">🍪</span></span>
          <button className="btn" onClick={() => { closeCookie(); if (!reduced()) setFeast(true); cookieStorm() }}>
            {lang === 'en' ? 'Eat it' : '食べる'}
          </button>
        </div>
      )}
      {storm && (
        <div className="cookie-storm" aria-hidden="true">
          {storm.map((c) => <span key={c.id} style={{ ['--x' as string]: `${c.x}vw`, ['--y' as string]: `${c.y}vh`, ['--s' as string]: `${c.s}px`, ['--r' as string]: `${c.r}deg`, ['--d' as string]: `${c.d}s`, ['--dl' as string]: `${c.dl}s` }}>🍪</span>)}
        </div>
      )}
      {finale && (
        <div className="finale" aria-hidden="true">
          <span>🚀</span><b>{lang === 'en' ? 'THANK YOU' : 'ありがとうございました'}</b>
        </div>
      )}
    </div>
  )
}

/** What the stuffed pet robot says each time the word cookie is typed at it, in order. */
const NO_MORE: { en: string; ja: string }[] = [
  { en: 'No. Absolutely not.', ja: 'いいえ。絶対に無理です。' },
  { en: 'Do not show me that cookie.', ja: 'そのクッキーを見せないでください。' },
  { en: 'I cannot. I physically cannot.', ja: '無理です。物理的に無理です。' },
  { en: 'Ask me again in an hour.', ja: '1時間後にまた聞いてください。' },
  { en: 'My belly has filed a complaint.', ja: 'おなかが苦情を申し立てています。' },
  { en: 'I can see the cookie from here. It can see me.', ja: 'ここからクッキーが見えます。向こうからも見られています。' },
  { en: 'One more and I become a cookie.', ja: 'もう1枚食べたら、私がクッキーになります。' },
  { en: 'That is the fourth time. I am keeping count.', ja: 'これで4回目です。数えています。' },
  { en: 'Fine. I will think about it. Very slowly.', ja: 'わかりました。考えます。とてもゆっくり。' },
  { en: 'I am on a cookie-free diet. Starting now.', ja: '私はクッキー抜きダイエット中です。今から。' },
  { en: 'Please stop. I can hear them calling.', ja: 'やめてください。呼ぶ声が聞こえます。' },
  { en: 'You are enjoying this, are you not.', ja: '楽しんでいますね。' },
]

/** Types a hidden word into the page, letter by letter, so the gag that listens for it runs exactly as if it had been typed. */
const typeWord = (id: string) => { for (const ch of id) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true })) }

/** A 90 s clip that plays with sound and repeats until the visitor closes the popup. Falls back to muted if the browser blocks sound. */
function LoopVideo({ className, name, label }: { className: string; name: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [needTap, setNeedTap] = useState(false)
  // the speaker button controls the sound of these videos too: on by default, and it works while they play.
  // These open after a click or a typed word, so sound is allowed; if a browser still blocks it, a visible "tap to play" button appears.
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const apply = () => { v.muted = isMuted() }
    apply()
    void v.play().catch(() => setNeedTap(true))
    // away from the window (not only a hidden tab), it waits
    const here = onPresence((gone) => { if (gone) v.pause(); else if (v.paused && !needTap) void v.play().catch(() => undefined) })
    if (isAway()) v.pause()
    const off = onMuteChange(() => { apply(); if (v.paused && !isAway()) void v.play().catch(() => undefined) })
    return () => { off(); here(); unloadWhenGone(v) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // switched off in config.ts (HOST_THIRD_PARTY_CLIPS): nothing is loaded, the pet robot's line stands in
  if (!HOST_THIRD_PARTY_CLIPS) return <p className="clip-fallback">{label}</p>
  return (
    <>
      <video ref={ref} className={className} src={`${import.meta.env.BASE_URL}media/vid/${name}.mp4`} poster={`${import.meta.env.BASE_URL}media/img/${name}-poster.webp`} aria-label={label} autoPlay loop playsInline preload="auto" />
      {needTap && <button className="btn clip-tap" onClick={() => { void ref.current?.play().catch(() => undefined); setNeedTap(false) }}>{'▶'} Tap to play</button>}
    </>
  )
}

/**
 * Barrel roll: header, page and footer swing round the middle of the window together: a small wind-up the wrong way,
 * a fast full turn while the page shrinks and blurs, a small overshoot, then it lands. (Fixed things, like the robot and the buttons, stay put.)
 */
function spinPage(done: () => void): () => void {
  const html = document.documentElement
  const els = ['.site-header', 'main', 'footer'].map((q) => document.querySelector<HTMLElement>(q)).filter((e): e is HTMLElement => !!e)
  html.classList.add('rolling')
  sfx('whoosh')
  const frames: Keyframe[] = [
    { offset: 0, transform: 'rotate(0deg) scale(1)', filter: 'blur(0px)', easing: 'cubic-bezier(.3, 0, .6, 1)' },
    { offset: 0.16, transform: 'rotate(-10deg) scale(0.97)', filter: 'blur(0px)', easing: 'cubic-bezier(.6, 0, .35, 1)' },
    { offset: 0.62, transform: 'rotate(375deg) scale(0.74)', filter: 'blur(2.5px)', easing: 'cubic-bezier(.3, 0, .3, 1)' },
    { offset: 0.8, transform: 'rotate(356deg) scale(0.98)', filter: 'blur(0.5px)', easing: 'cubic-bezier(.4, 0, .2, 1)' },
    { offset: 1, transform: 'rotate(360deg) scale(1)', filter: 'blur(0px)' },
  ]
  const anims = els.map((el) => {
    const r = el.getBoundingClientRect() // spin round the middle of the window, wherever the page is scrolled to
    el.style.transformOrigin = `${innerWidth / 2 - r.left}px ${innerHeight / 2 - r.top}px`
    return el.animate(frames, { duration: 1900 })
  })
  const thud = window.setTimeout(() => sfx('thud'), 1450)
  let stopped = false
  const settle = () => { els.forEach((el) => { el.style.transformOrigin = '' }); html.classList.remove('rolling') }
  Promise.all(anims.map((a) => a.finished.catch(() => null))).then(() => {
    if (stopped) return
    settle()
    done()
  })
  return () => { stopped = true; clearTimeout(thud); anims.forEach((a) => a.cancel()); settle() }
}

/**
 * G1: gravity breaks. Everything on the whole page (not just what is on screen) falls toward the bottom of the page
 * (dir 1) or up to the top (dir -1), and the page itself scrolls that way so you watch it all land. stop() puts everything back and scrolls home.
 */
function gravityCollapse(dir: 1 | -1 = 1, opts: { keepHeader?: boolean; inView?: boolean } = {}): { stop: (slow?: boolean) => number; finish: () => void } {
  const startY = scrollY
  // sections skip rendering while off screen (content-visibility); force them to lay out so every element can be measured
  document.documentElement.classList.add('all-visible')
  void document.body.offsetHeight
  // Atomic units fall as one piece (cards, figures, simulations, buttons, pictures); text blocks fall on their own.
  const ATOM = '.card, figure, .sim, .badge, .tag, .chip, .btn, button, img, canvas, svg, video, .open, summary, label, input, select, .brand, .stamp'
  const TEXT = 'h1, h2, h3, h4, p, li, dt, dd, figcaption, a, span, td, th, small, strong, em'
  const root = document.body
  const header = opts.keepHeader ? null : document.querySelector<HTMLElement>('.site-header')
  const pinned = opts.keepHeader ? document.querySelector<HTMLElement>('.site-header') : null
  const pinnedStyle = pinned?.getAttribute('style') ?? null
  if (pinned) {
    const wasAway = pinned.getBoundingClientRect().bottom <= 0
    pinned.style.position = 'sticky'; pinned.style.top = '0'; pinned.style.zIndex = '800'
    if (wasAway) pinned.animate([{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.23, 1, .32, 1)' })
  }
  const savedHeader = header?.getAttribute('style') ?? null
  // the sticky header becomes an ordinary block at the current scroll position, so it can fall with everything else
  if (header) { header.style.position = 'absolute'; header.style.top = `${scrollY}px`; header.style.left = '0'; header.style.right = '0' }

  const units: HTMLElement[] = []
  const walk = (el: HTMLElement) => {
    if (el.closest('.chaos-layer, .stars, .scenery, script, style, .skip, .sudo-live, .sudo-layer, .sudo-reveal') || (opts.keepHeader && el.closest('.site-header')) || el.hidden || el.getAttribute('aria-hidden') === 'true' && !el.matches(ATOM)) return
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return
    const r = el.getBoundingClientRect()
    if (el.matches(ATOM)) { if (r.width > 8 && r.height > 8 && r.width < innerWidth - 2) units.push(el); return }
    const kids = [...el.children] as HTMLElement[]
    const hasBlockKid = kids.some((k) => k.matches(TEXT) && getComputedStyle(k).display !== 'inline' || k.matches(ATOM) || k.children.length)
    if (el.matches(TEXT) && (!hasBlockKid || el.matches('p, li, h1, h2, h3, h4, dt, dd, figcaption'))) {
      if (r.width > 8 && r.height > 8 && r.width < innerWidth - 2 && (el.textContent ?? '').trim()) units.push(el)
      return
    }
    kids.forEach(walk)
  }
  walk(root)
  // `inView` (the pretend wipe, which is over in two seconds): only what is on screen falls, onto a floor at the bottom of the screen,
  // and the page does not scroll. With the floor at the end of the document, a short fall just looks like scrolling.
  if (opts.inView) {
    const onScreen = units.filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight })
    units.length = 0; units.push(...onScreen)
  }
  // keep the biggest if there are too many for the physics engine
  const CAP = matchMedia('(pointer: coarse)').matches ? 220 : 380 // fewer bodies on a phone keeps it at 60 fps
  const picked = units.length > CAP
    ? units.map((e) => ({ e, a: e.getBoundingClientRect().width * e.getBoundingClientRect().height })).sort((x, y) => y.a - x.a).slice(0, CAP).map((x) => x.e)
    : units

  const { Engine, Bodies, Composite, Runner } = Matter
  const W = innerWidth, docH = document.documentElement.scrollHeight
  // a very long page needs stronger gravity, so even what starts at the top lands within a few seconds
  const engine = Engine.create({ gravity: { x: 0, y: 1.1 * dir * (opts.inView ? 1.5 : Math.min(3.2, Math.max(1, docH / 9000))) }, enableSleeping: true })
  const floorY = opts.inView ? scrollY + innerHeight : docH
  const walls = [
    // a very thick floor (or ceiling), so fast bodies cannot tunnel through it
    Bodies.rectangle(W / 2, dir === 1 ? floorY + 1500 : -1500, W * 2, 3000, { isStatic: true }),
    Bodies.rectangle(-40, docH / 2, 80, docH * 2, { isStatic: true }),
    Bodies.rectangle(W + 40, docH / 2, 80, docH * 2, { isStatic: true }),
  ]
  // measure everything first, then change styles (making inline things inline-block can shift neighbours)
  const rects = picked.map((el) => el.getBoundingClientRect())
  const items = picked.map((el, i) => {
    const r = rects[i]
    const cx = r.left + scrollX + r.width / 2, cy = r.top + scrollY + r.height / 2
    const body = Bodies.rectangle(cx, cy, r.width, r.height, { restitution: 0.2, friction: 0.7, sleepThreshold: 40 })
    return { el, body, cx, cy, saved: el.getAttribute('style') }
  })
  for (const i of items) {
    const cs = getComputedStyle(i.el)
    if (cs.display === 'inline') i.el.style.display = 'inline-block'
    i.el.style.transition = 'none'
    if (cs.position === 'static') i.el.style.position = 'relative'
    i.el.style.zIndex = '5'
  }
  Composite.add(engine.world, [...walls, ...items.map((i) => i.body)])
  // each piece comes loose with a little spin of its own, so they tumble instead of sliding down in formation
  if (opts.inView) for (const i of items) { Matter.Body.setAngularVelocity(i.body, (Math.random() - 0.5) * 0.09); Matter.Body.setVelocity(i.body, { x: (Math.random() - 0.5) * 3, y: -Math.random() * 3 }) }
  let lastHit = 0
  Matter.Events.on(engine, 'collisionStart', (ev) => {
    const now = performance.now()
    if (now - lastHit < 55) return
    let best: (typeof ev.pairs)[number] | null = null, bestV = 0
    for (const p of ev.pairs) { const v = Math.max(p.bodyA.speed, p.bodyB.speed); if (v > bestV) { bestV = v; best = p } }
    if (!best || bestV < 1.5) return
    lastHit = now
    impact(Math.min(1, bestV / 16), best.bodyA.isStatic || best.bodyB.isStatic)
  })
  const prev = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  const runner = Runner.create()
  Runner.run(runner, engine)
  // the engine rests while the tab is hidden, and bodies already go to sleep when they stop moving (enableSleeping)
  const onVis = () => { if (document.hidden) Runner.stop(runner); else Runner.run(runner, engine) }
  document.addEventListener('visibilitychange', onVis)
  // fling: grab any piece and let go; it keeps its momentum
  const mouse = Matter.Mouse.create(document.documentElement)
  const mc = Matter.MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.15, render: { visible: false } } })
  Composite.add(engine.world, mc)
  const m = mouse as unknown as { element: HTMLElement; mousewheel: EventListener; mousemove: EventListener; mousedown: EventListener; mouseup: EventListener; touchmove: EventListener; touchstart: EventListener; touchend: EventListener }
  m.element.removeEventListener('mousewheel', m.mousewheel); m.element.removeEventListener('DOMMouseScroll', m.mousewheel); m.element.removeEventListener('wheel', m.mousewheel)
  let raf = 0
  const t0 = performance.now()
  const target = dir === 1 ? Math.max(0, docH - innerHeight) : 0
  let lastAim = 0, aim = target
  const heapTarget = () => {
    // the window of the page that holds the most stuff (by area), so the viewport is never an empty stretch of sky
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight)
    const pts = items.map((i) => ({ y: i.body.position.y, a: Math.min(innerHeight, i.body.bounds.max.y - i.body.bounds.min.y) * Math.min(innerWidth, i.body.bounds.max.x - i.body.bounds.min.x) }))
    if (!pts.length) return target
    let best = -1, bestY = target
    for (let s0 = 0; s0 <= maxScroll; s0 += 120) {
      let sum = 0
      for (const q of pts) if (q.y > s0 - 60 && q.y < s0 + innerHeight + 60) sum += q.a
      if (sum > best * 1.02 || (dir === 1 && sum >= best)) { best = sum; bestY = s0 }
    }
    return bestY
  }
  const draw = () => {
    for (const i of items) {
      if (i.body.isSleeping) continue
      i.el.style.transform = `translate(${i.body.position.x - i.cx}px, ${i.body.position.y - i.cy}px) rotate(${i.body.angle}rad)`
    }
    // the page itself drops to the floor (or rises to the ceiling), slowly at first like something falling
    const u = Math.min(1, (performance.now() - t0) / 4200)
    // at the end, settle where the heap actually is (not just the bottom of the page), so the viewport is never an empty stretch
    if (u >= 1 && performance.now() - lastAim > 400) { lastAim = performance.now(); aim = heapTarget() }
    const end = u < 1 ? target : aim
    if (!opts.inView) window.scrollTo({ top: startY + (end - startY) * u * u, behavior: 'instant' })
    raf = requestAnimationFrame(draw)
  }
  draw()
  let settle: (() => void) | null = null // set while the pieces are on their way back
  return {
    /** Whatever is still on its way back is put back at once, and the page is where the visitor left it. */
    finish() { settle?.() },
    stop(slow = false) {
      const ms = slow ? 20000 : 900 // "slowly" means slowly: everything drifts back over twenty seconds, behind a blank page, with a countdown
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVis)
      for (const ev of ['mousemove', 'mousedown', 'mouseup'] as const) m.element.removeEventListener(ev, m[ev])
      for (const ev of ['touchmove', 'touchstart', 'touchend'] as const) m.element.removeEventListener(ev, m[ev])
      Runner.stop(runner); Composite.clear(engine.world, false); Engine.clear(engine)
      for (const i of items) { i.el.style.transition = `transform ${ms}ms cubic-bezier(.45, 0, .3, 1)`; i.el.style.transform = 'none' }
      document.body.style.overflow = prev
      // glide back to where the visitor was, at the same pace; any wheel, touch or key press hands scrolling back to them
      const from = scrollY, t1 = performance.now()
      let scrolling = true
      const stopScroll = () => { scrolling = false }
      // listened for from the next moment on: the key press that asked for this (Enter on a kill command) is still on its way up
      window.setTimeout(() => { for (const ev of ['wheel', 'touchstart', 'keydown'] as const) addEventListener(ev, stopScroll, { once: true, passive: true }) }, 0)
      const glide = () => {
        if (!scrolling) return
        const u = Math.min(1, (performance.now() - t1) / ms)
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2
        window.scrollTo({ top: from + (startY - from) * e, behavior: 'instant' })
        if (u < 1) requestAnimationFrame(glide)
      }
      glide()
      const tidyUp = () => {
        settle = null
        for (const i of items) { if (i.saved === null) i.el.removeAttribute('style'); else i.el.setAttribute('style', i.saved) }
        if (header) { if (savedHeader === null) header.removeAttribute('style'); else header.setAttribute('style', savedHeader) }
        if (pinned) { if (pinnedStyle === null) pinned.removeAttribute('style'); else pinned.setAttribute('style', pinnedStyle) }
        document.documentElement.classList.remove('all-visible')
      }
      const later = window.setTimeout(tidyUp, ms + 100)
      settle = () => {
        clearTimeout(later)
        scrolling = false
        for (const i of items) i.el.style.transition = 'none'
        void document.body.offsetHeight // the pieces are home before their styles are handed back
        tidyUp()
        window.scrollTo({ top: startY, behavior: 'instant' })
      }
      return ms
    },
  }
}
