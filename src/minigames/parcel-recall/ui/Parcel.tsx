import type { ReactNode } from 'react';
import { PARCELS } from '../shared';
import css from './parcels.module.css';

/** In the order of PARCELS. Each has its own outline, its own pattern and its own colour, so any one of them is enough. */
const PICTURES: ReactNode[] = [
  <g key="box">
    <rect x="10" y="14" width="80" height="74" rx="4" fill="#4da3e0" />
    <path d="M50 14v74M10 51h80" stroke="#fff" strokeWidth="12" />
    <path d="M50 14v74M10 51h80" stroke="#10243a" strokeWidth="2" strokeDasharray="5 5" />
    <rect x="10" y="14" width="80" height="74" rx="4" fill="none" />
  </g>,
  <g key="ball">
    <circle cx="50" cy="51" r="41" fill="#f3a712" />
    {[[50, 51], [50, 25], [50, 77], [27, 38], [73, 38], [27, 64], [73, 64]].map(([x, y]) => (
      <circle key={`${x}/${y}`} cx={x} cy={y} r="7" fill="#10243a" stroke="none" />
    ))}
  </g>,
  <g key="tent">
    <path d="M50 8 95 90H5z" fill="#fff" />
    <path d="M39 28h22l9 16H30zM21 61h58l9 16H12z" fill="#1d8a63" stroke="none" />
    <path d="M50 8 95 90H5z" fill="none" />
  </g>,
  <g key="star">
    <path d="M50 5 63 36 97 39 71 61 79 94 50 76 21 94 29 61 3 39 37 36z" fill="#d6406f" />
  </g>,
];

/** One parcel. `small` leaves the name to a screen reader, for places where many parcels stand in a row. */
export const Parcel = ({ parcel, small = false }: { parcel: number; small?: boolean }) => (
  <span className={css.parcel}>
    <svg viewBox="0 0 100 100" aria-hidden="true" stroke="#10243a" strokeWidth="5" strokeLinejoin="round">
      {PICTURES[parcel]}
    </svg>
    <span className={small ? css.unseen : css.name}>{PARCELS[parcel]}</span>
  </span>
);

/** An answer next to the right order. What scored has a tick and a solid frame, and the rest a cross and a dashed one. */
export const Marked = ({ guess, order }: { guess: number[]; order: number[] }) => (
  <ol className={css.row}>
    {guess.map((parcel, place) => {
      const right = parcel === order[place];
      return (
        <li key={place} className={right ? css.right : css.wrong}>
          <Parcel parcel={parcel} small />
          <b aria-label={right ? 'right' : 'wrong'}>{right ? '✓' : '✗'}</b>
        </li>
      );
    })}
  </ol>
);

/** The parcels in a row, with their places. */
export const Row = ({ parcels, named = false }: { parcels: number[]; named?: boolean }) => (
  <ol className={css.row}>
    {parcels.map((parcel, place) => (
      <li key={place} className={css.plain}>
        <Parcel parcel={parcel} small={!named} />
      </li>
    ))}
  </ol>
);

