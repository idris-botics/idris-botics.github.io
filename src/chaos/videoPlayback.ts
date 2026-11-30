// The videos a visitor is there to watch or hear: the takeovers and the project videos they open or press play on. The site's own quiet
// loops (the hero reel, which never stops, and the project tiles) do not count, or the pet robot could never speak on the home page.
const WATCHED = 'video.rick-video, video.cena-video, video.clip-video, video.lb-video, video.spot-video'

export function hasPlayingVideo(): boolean {
  return typeof document !== 'undefined'
    && Array.from(document.querySelectorAll<HTMLVideoElement>(WATCHED)).some((video) => !video.paused && !video.ended)
}
