# SonarQube comparison

## Average per group

| metric | noskill | oneskill | multipleskills | maxskills |
|---|---|---|---|---|
| issues_exported | 14.33 | 9.33 | 11 | 4.67 |
| ncloc | 6760 | 6026 | 3130.67 | 2145.67 |
| bugs | 2 | 1 | 2.67 | 2.33 |
| vulnerabilities | 6.67 | 4.33 | 4 | 1 |
| code_smells | 5.67 | 4 | 4.33 | 1.33 |
| security_hotspots | 0 | 0 | 0 | 0 |
| duplicated_lines_density | 1.07 | 0.93 | 0.20 | 0 |
| complexity | 1707.33 | 1516.67 | 1068.67 | 814.33 |
| cognitive_complexity | 855.33 | 712 | 450.67 | 291.33 |
| sqale_index | 50.33 | 42 | 40.67 | 20.67 |
| reliability_rating | 3.33 | 2.67 | 3 | 3 |
| security_rating | 3 | 3 | 3 | 2 |
| sqale_rating | 1 | 1 | 1 | 1 |
| coverage |  |  |  |  |

## Every run

| metric | noskill run1 | noskill run2 | noskill run3 | noskill avg | oneskill run1 | oneskill run2 | oneskill run3 | oneskill avg | multipleskills run1 | multipleskills run2 | multipleskills run3 | multipleskills avg | maxskills run1 | maxskills run2 | maxskills run3 | maxskills avg |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| issues_exported | 16 | 9 | 18 | 14.33 | 7 | 11 | 10 | 9.33 | 10 | 10 | 13 | 11 | 4 | 4 | 6 | 4.67 |
| ncloc | 6598 | 5243 | 8439 | 6760 | 5839 | 6126 | 6113 | 6026 | 1889 | 4942 | 2561 | 3130.67 | 2005 | 2136 | 2296 | 2145.67 |
| bugs | 3 | 1 | 2 | 2 | 2 | 0 | 1 | 1 | 1 | 3 | 4 | 2.67 | 2 | 1 | 4 | 2.33 |
| vulnerabilities | 8 | 5 | 7 | 6.67 | 1 | 6 | 6 | 4.33 | 2 | 2 | 8 | 4 | 1 | 1 | 1 | 1 |
| code_smells | 5 | 3 | 9 | 5.67 | 4 | 5 | 3 | 4 | 7 | 5 | 1 | 4.33 | 1 | 2 | 1 | 1.33 |
| security_hotspots | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| duplicated_lines_density | 1.30 | 0.70 | 1.20 | 1.07 | 1.60 | 0.70 | 0.50 | 0.93 | 0 | 0.60 | 0 | 0.20 | 0 | 0 | 0 | 0 |
| complexity | 1720 | 1467 | 1935 | 1707.33 | 1547 | 1546 | 1457 | 1516.67 | 740 | 1532 | 934 | 1068.67 | 760 | 794 | 889 | 814.33 |
| cognitive_complexity | 867 | 717 | 982 | 855.33 | 767 | 731 | 638 | 712 | 275 | 742 | 335 | 450.67 | 249 | 269 | 356 | 291.33 |
| sqale_index | 34 | 27 | 90 | 50.33 | 44 | 52 | 30 | 42 | 32 | 70 | 20 | 40.67 | 20 | 22 | 20 | 20.67 |
| reliability_rating | 4 | 3 | 3 | 3.33 | 3 | 1 | 4 | 2.67 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| security_rating | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 2 | 2 | 2 | 2 |
| sqale_rating | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| coverage |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |

## Per 1,000 lines of code (ncloc)

Each run's value is divided by that run's own ncloc and multiplied by 1,000; the group figure is the average of those runs. Runs with no ncloc are left out. sqale_index is technical debt in minutes.

### Average per group

| metric | noskill | oneskill | multipleskills | maxskills |
|---|---|---|---|---|
| issues_exported /1k | 2.09 | 1.54 | 4.13 | 2.16 |
| bugs /1k | 0.29 | 0.17 | 0.90 | 1.07 |
| vulnerabilities /1k | 1.00 | 0.71 | 1.53 | 0.47 |
| code_smells /1k | 0.80 | 0.66 | 1.70 | 0.62 |
| complexity /1k | 256.59 | 251.88 | 355.48 | 379.32 |
| cognitive_complexity /1k | 128.17 | 118.35 | 142.18 | 135.06 |
| sqale_index /1k | 6.99 | 6.98 | 12.97 | 9.66 |

### Every run

| metric | noskill run1 | noskill run2 | noskill run3 | noskill avg | oneskill run1 | oneskill run2 | oneskill run3 | oneskill avg | multipleskills run1 | multipleskills run2 | multipleskills run3 | multipleskills avg | maxskills run1 | maxskills run2 | maxskills run3 | maxskills avg |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| issues_exported /1k | 2.42 | 1.72 | 2.13 | 2.09 | 1.20 | 1.80 | 1.64 | 1.54 | 5.29 | 2.02 | 5.08 | 4.13 | 2.00 | 1.87 | 2.61 | 2.16 |
| bugs /1k | 0.45 | 0.19 | 0.24 | 0.29 | 0.34 | 0.00 | 0.16 | 0.17 | 0.53 | 0.61 | 1.56 | 0.90 | 1.00 | 0.47 | 1.74 | 1.07 |
| vulnerabilities /1k | 1.21 | 0.95 | 0.83 | 1.00 | 0.17 | 0.98 | 0.98 | 0.71 | 1.06 | 0.40 | 3.12 | 1.53 | 0.50 | 0.47 | 0.44 | 0.47 |
| code_smells /1k | 0.76 | 0.57 | 1.07 | 0.80 | 0.69 | 0.82 | 0.49 | 0.66 | 3.71 | 1.01 | 0.39 | 1.70 | 0.50 | 0.94 | 0.44 | 0.62 |
| complexity /1k | 260.69 | 279.80 | 229.29 | 256.59 | 264.94 | 252.37 | 238.34 | 251.88 | 391.74 | 310.00 | 364.70 | 355.48 | 379.05 | 371.72 | 387.20 | 379.32 |
| cognitive_complexity /1k | 131.40 | 136.75 | 116.36 | 128.17 | 131.36 | 119.33 | 104.37 | 118.35 | 145.58 | 150.14 | 130.81 | 142.18 | 124.19 | 125.94 | 155.05 | 135.06 |
| sqale_index /1k | 5.15 | 5.15 | 10.66 | 6.99 | 7.54 | 8.49 | 4.91 | 6.98 | 16.94 | 14.16 | 7.81 | 12.97 | 9.98 | 10.30 | 8.71 | 9.66 |
