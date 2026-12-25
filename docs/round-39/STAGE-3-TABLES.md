# Stage 3 · Detailed counts

Source [stage3.jsonl](stage3.jsonl). Each policy covers 1,200 matches or 4,600 team appearances. In a given match all teams share the same shopping policy. See [study notes](STAGE-3.md) for definitions.

## Average per match

| Policy | Stars bought | Coins spent on stars | Coins spent shopping | Items bought | Checks short of funds | Casino visits |
|---|---:|---:|---:|---:|---:|---:|
| saver | 9.25 | 222.08 | 0.00 | 0.00 | 8.8% | 12.53 |
| conservative | 8.51 | 196.19 | 186.07 | 23.70 | 24.4% | 14.93 |
| balanced | 7.73 | 171.92 | 226.90 | 28.48 | 32.8% | 15.81 |
| aggressive | 7.06 | 152.17 | 259.66 | 32.09 | 37.9% | 16.32 |
| movement | 7.87 | 175.94 | 221.75 | 33.89 | 39.1% | 17.14 |
| support | 7.71 | 170.29 | 236.66 | 32.89 | 32.5% | 15.87 |
| opportunistic | 7.43 | 162.71 | 261.59 | 33.56 | 36.5% | 15.90 |

## Stars purchased per match, 100 matches per cell

| Roster | Stage 2 | saver | conservative | balanced | aggressive | movement | support | opportunistic |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 3 solo | 6.74 | 6.60 | 6.14 | 5.84 | 5.45 | 6.13 | 5.96 | 6.03 |
| 4 | 6.75 | 6.62 | 6.17 | 5.81 | 5.47 | 6.12 | 5.92 | 5.98 |
| 5 solo | 8.53 | 8.40 | 7.82 | 6.86 | 6.43 | 7.30 | 7.29 | 6.60 |
| 6 | 8.58 | 8.38 | 7.84 | 6.94 | 6.48 | 7.40 | 7.34 | 6.60 |
| 7 solo | 9.23 | 9.55 | 8.79 | 8.11 | 7.27 | 7.80 | 7.78 | 7.81 |
| 7 trio | 8.58 | 8.38 | 7.84 | 6.94 | 6.48 | 7.40 | 7.34 | 6.60 |
| 8 | 9.15 | 9.46 | 8.81 | 8.16 | 7.23 | 7.86 | 7.80 | 7.87 |
| 9 solo | 10.94 | 10.96 | 9.68 | 8.83 | 7.99 | 9.02 | 8.71 | 8.29 |
| 9 trio | 9.15 | 9.46 | 8.81 | 8.16 | 7.23 | 7.86 | 7.80 | 7.87 |
| 10 | 10.86 | 10.86 | 9.65 | 8.85 | 8.00 | 8.97 | 8.58 | 8.36 |
| 11 solo | 11.72 | 11.43 | 10.88 | 9.36 | 8.73 | 9.57 | 9.45 | 8.77 |
| 11 trio | 10.86 | 10.86 | 9.65 | 8.85 | 8.00 | 8.97 | 8.58 | 8.36 |

## Average per team per match

| Policy | Shop visits | Sends | Uses | Discards | Left over | Attacks made | Blocks | Prompts |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| saver | 5.68 | 1.38 | 1.71 | 0.00 | 0.40 | 0.68 | 0.03 | 10.07 |
| conservative | 5.47 | 4.21 | 6.66 | 0.03 | 1.47 | 1.92 | 0.26 | 18.19 |
| balanced | 5.43 | 4.72 | 7.64 | 0.03 | 1.74 | 2.17 | 0.29 | 20.00 |
| aggressive | 5.35 | 5.34 | 8.52 | 0.04 | 1.79 | 2.94 | 0.34 | 22.12 |
| movement | 5.49 | 5.71 | 9.15 | 0.04 | 1.56 | 0.96 | 0.06 | 21.33 |
| support | 5.41 | 4.11 | 6.58 | 0.23 | 3.59 | 1.41 | 0.69 | 18.33 |
| opportunistic | 5.36 | 5.33 | 9.03 | 0.03 | 1.64 | 2.61 | 0.28 | 22.27 |

Blocks include Insurance in a lost Duel and protection from a trapped lever. Attack counts cover direct hostile item uses. These counts have different denominators. Sends and choices to discard are logged separately from prompts.

## Catalogue totals across 8,400 matches

Free includes Item spaces and Lucky grants. Uses include active, passive and reactive consumption. Mean hold measures elapsed board moves divided by team count among used copies. Transfers and theft preserve the original acquisition time. Unlucky losses are separate from voluntary discards. Theft moves a copy between bags, so it cancels out in these totals.

| Item | Bought | Free | Used | Mean hold in rounds | Discarded | Lost | Left over |
|---|---:|---:|---:|---:|---:|---:|---:|
| Stride | 17,669 | 1,686 | 18,982 | 1.42 | 18 | 4 | 351 |
| Second Chance | 28,981 | 3,324 | 30,537 | 2.44 | 62 | 86 | 1,620 |
| Shield | 24,504 | 3,042 | 8,672 | 10.55 | 599 | 593 | 17,682 |
| Brakes | 1,910 | 1,609 | 1,101 | 13.44 | 140 | 122 | 2,156 |
| Double Dice | 20,906 | 3,522 | 24,265 | 1.12 | 0 | 2 | 161 |
| Pace Setter | 3,139 | 2,128 | 4,979 | 2.66 | 8 | 18 | 262 |
| Relay Baton | 3,655 | 2,586 | 5,963 | 1.36 | 0 | 0 | 278 |
| Perfect Six | 1,525 | 617 | 1,914 | 1.57 | 0 | 3 | 225 |
| Dead Weight | 1,700 | 3,378 | 4,970 | 1.36 | 0 | 0 | 108 |
| Heist Contract | 2,360 | 640 | 2,806 | 1.45 | 11 | 0 | 183 |
| Detour | 4,138 | 1,657 | 5,567 | 1.70 | 11 | 0 | 217 |
| Tripwire | 12,775 | 5,332 | 17,875 | 1.30 | 12 | 2 | 218 |
| Bag Snatch | 7,506 | 3,367 | 10,527 | 1.48 | 12 | 9 | 325 |
| Rain Boots | 1,327 | 1,553 | 1,208 | 10.25 | 185 | 39 | 1,448 |
| Loyalty Card | 2,135 | 1,844 | 2,966 | 5.17 | 5 | 39 | 969 |
| Safety Net | 7,477 | 1,560 | 3,341 | 9.92 | 175 | 99 | 5,422 |
| Payday | 11,693 | 3,493 | 14,959 | 0.74 | 13 | 28 | 186 |
| Remote Lever | 2,885 | 610 | 3,386 | 1.12 | 0 | 0 | 109 |
| Star Compass | 8,991 | 2,993 | 9,395 | 4.68 | 37 | 48 | 2,504 |
| Portal | 4,422 | 3,413 | 7,494 | 1.99 | 7 | 18 | 316 |
| Loaded Dice | 1,764 | 641 | 2,256 | 1.31 | 0 | 0 | 149 |
| Counterfeit Coin | 3,415 | 490 | 219 | 4.24 | 9 | 21 | 3,656 |
| Reverse Gear | 20,287 | 3,907 | 10,759 | 15.01 | 421 | 1,104 | 11,910 |
| Sabotaged Lever | 6,446 | 3,044 | 8,859 | 1.91 | 44 | 15 | 572 |
| Insurance Policy | 3,374 | 778 | 314 | 4.16 | 10 | 7 | 3,821 |
| Time Capsule | 1,418 | 1,723 | 2,855 | 1.36 | 0 | 0 | 286 |
| Switcheroo | 1,833 | 713 | 2,400 | 1.30 | 0 | 2 | 144 |
| Gust | 7,632 | 4,238 | 11,717 | 1.70 | 4 | 0 | 149 |
| Star Signal | 2,771 | 842 | 3,440 | 1.38 | 26 | 0 | 147 |
| Star Challenge | 2,887 | 648 | 3,055 | 1.41 | 19 | 3 | 458 |
