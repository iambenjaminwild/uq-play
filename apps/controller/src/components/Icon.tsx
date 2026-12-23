/**
 * Icon — inline Bootstrap Icons, bundled at build time (no CDN/network).
 * SVGs are imported as raw strings; they already carry fill="currentColor",
 * so icons follow the theme variables automatically.
 */
import moonStarsFill from 'bootstrap-icons/icons/moon-stars-fill.svg?raw';
import sunFill from 'bootstrap-icons/icons/sun-fill.svg?raw';
import micFill from 'bootstrap-icons/icons/mic-fill.svg?raw';
import clipboard from 'bootstrap-icons/icons/clipboard.svg?raw';
import checkCircleFill from 'bootstrap-icons/icons/check-circle-fill.svg?raw';
import exclamationTriangleFill from 'bootstrap-icons/icons/exclamation-triangle-fill.svg?raw';
import boxArrowRight from 'bootstrap-icons/icons/box-arrow-right.svg?raw';
import boomboxFill from 'bootstrap-icons/icons/boombox-fill.svg?raw';
import musicNoteBeamed from 'bootstrap-icons/icons/music-note-beamed.svg?raw';
import starFill from 'bootstrap-icons/icons/star-fill.svg?raw';
import fire from 'bootstrap-icons/icons/fire.svg?raw';
import heartFill from 'bootstrap-icons/icons/heart-fill.svg?raw';
import lightningChargeFill from 'bootstrap-icons/icons/lightning-charge-fill.svg?raw';
import trophyFill from 'bootstrap-icons/icons/trophy-fill.svg?raw';
import emojiSunglassesFill from 'bootstrap-icons/icons/emoji-sunglasses-fill.svg?raw';
import rocketTakeoffFill from 'bootstrap-icons/icons/rocket-takeoff-fill.svg?raw';
import peopleFill from 'bootstrap-icons/icons/people-fill.svg?raw';
import moonFill from 'bootstrap-icons/icons/moon-fill.svg?raw';
import lockFill from 'bootstrap-icons/icons/lock-fill.svg?raw';
import arrowRepeat from 'bootstrap-icons/icons/arrow-repeat.svg?raw';
import list from 'bootstrap-icons/icons/list.svg?raw';
import xLg from 'bootstrap-icons/icons/x-lg.svg?raw';
import infoCircle from 'bootstrap-icons/icons/info-circle.svg?raw';
import questionCircle from 'bootstrap-icons/icons/question-circle.svg?raw';
import shieldLock from 'bootstrap-icons/icons/shield-lock.svg?raw';
import fileText from 'bootstrap-icons/icons/file-text.svg?raw';
import arrowLeft from 'bootstrap-icons/icons/arrow-left.svg?raw';
import bug from 'bootstrap-icons/icons/bug.svg?raw';
import send from 'bootstrap-icons/icons/send.svg?raw';
import envelope from 'bootstrap-icons/icons/envelope.svg?raw';
import share from 'bootstrap-icons/icons/share.svg?raw';
import download from 'bootstrap-icons/icons/download.svg?raw';
import search from 'bootstrap-icons/icons/search.svg?raw';

const ICONS = {
  'moon-stars-fill': moonStarsFill,
  'sun-fill': sunFill,
  'mic-fill': micFill,
  clipboard,
  'check-circle-fill': checkCircleFill,
  'exclamation-triangle-fill': exclamationTriangleFill,
  'box-arrow-right': boxArrowRight,
  'boombox-fill': boomboxFill,
  'music-note-beamed': musicNoteBeamed,
  'star-fill': starFill,
  fire,
  'heart-fill': heartFill,
  'lightning-charge-fill': lightningChargeFill,
  'trophy-fill': trophyFill,
  'emoji-sunglasses-fill': emojiSunglassesFill,
  'rocket-takeoff-fill': rocketTakeoffFill,
  'people-fill': peopleFill,
  'moon-fill': moonFill,
  'lock-fill': lockFill,
  'arrow-repeat': arrowRepeat,
  list,
  'x-lg': xLg,
  'info-circle': infoCircle,
  'question-circle': questionCircle,
  'shield-lock': shieldLock,
  'file-text': fileText,
  'arrow-left': arrowLeft,
  bug,
  send,
  envelope,
  share,
  download,
  search,
} as const;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

interface Props {
  name: IconName;
  size?: number;
  className?: string;
  decorative?: boolean;
}

export function Icon({ name, size = 20, className, decorative = true }: Props) {
  return (
    <span
      className={className ? `icon ${className}` : 'icon'}
      style={{ width: size, height: size }}
      aria-hidden={decorative || undefined}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
